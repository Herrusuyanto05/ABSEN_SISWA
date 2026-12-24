const WEB_APP_URL = "https://script.google.com/macros/s/AKfycbwuT9M10_LdHxmJ_3sxKy719NGw2cWW-7mwIm5ewZWtug-v1e2AyackI_vrUX0zfuJt9A/exec";

const STORAGE_KEY_ANTREAN = "absen_digital_antrean_v1";
const STORAGE_KEY_HITUNG_SCAN = "absen_digital_hitung_scan_v1";
const DURASI_TIMER_DETIK = 10 * 60; // 10 menit

let cacheSiswa = {};
let scanner = null;
let isProcessingScan = false;
let isSendingBatch = false;
let kameraAktif = false;

let timerInterval = null;
let sisaDetik = 0;

// ==========================================
// HELPER KOMUNIKASI KE APPS SCRIPT (CODE.GS)
// ==========================================
async function panggilServer(payload) {
  const res = await fetch(WEB_APP_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });
  return res.json();
}

function muatCacheSiswa() {
  panggilServer({ action: "getDaftarSiswa" })
    .then(res => {
      const list = res.data || [];
      cacheSiswa = {};
      list.forEach(s => {
        if (s.nisn) {
          cacheSiswa[String(s.nisn).trim()] = s;
        }
      });
    })
    .catch(() => {});
}

// ==========================================
// EFEK ANIMASI BERKELANJUTAN (NO TIMEOUT)
// ==========================================
function bersihkanEfek() {
  const lama = document.getElementById("fxLayer");
  if (lama) lama.remove();
}

function jalankanEfek(jenis) {
  if (!kameraAktif) {
    bersihkanEfek();
    return;
  }

  bersihkanEfek();
  const layer = document.createElement("div");
  layer.id = "fxLayer";
  layer.className = "fx-layer";
  document.body.appendChild(layer);

  if (jenis === "petasan") {
    const simbol = ["🎉", "🎊", "✨", "🎆", "🥳", "⭐"];
    for (let i = 0; i < 18; i++) {
      const el = document.createElement("span");
      el.className = "fx-confetti";
      el.textContent = simbol[i % simbol.length];
      el.style.left = (Math.random() * 94) + "%";
      el.style.animationDuration = (2.2 + Math.random() * 2.0).toFixed(2) + "s";
      el.style.animationDelay = (Math.random() * 2.5).toFixed(2) + "s";
      layer.appendChild(el);
    }
  } else if (jenis === "boom") {
    const badge = document.createElement("div");
    badge.className = "fx-boom-badge";
    badge.textContent = "💥 BOOM!";
    layer.appendChild(badge);
  } else if (jenis === "api") {
    const bg = document.createElement("div");
    bg.className = "fx-fire-bg";
    layer.appendChild(bg);

    for (let i = 0; i < 40; i++) {
      const api = document.createElement("span");
      api.className = "fx-fire-emoji";
      api.textContent = "🔥";
      api.style.left = (Math.random() * 94) + "%";
      api.style.top = (Math.random() * 94) + "%";
      api.style.fontSize = (28 + Math.random() * 34).toFixed(0) + "px";
      api.style.animationDuration = (0.9 + Math.random() * 1.1).toFixed(2) + "s";
      api.style.animationDelay = (Math.random() * 1.6).toFixed(2) + "s";
      layer.appendChild(api);
    }
  }
}

// ==========================================
// PENGHITUNG SCAN DUPLIKAT (LELUCON)
// ==========================================
function ambilDataHitungScan() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_HITUNG_SCAN);
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

function tambahHitungScan(nisn, kegiatan) {
  const data = ambilDataHitungScan();
  const key = `${tanggalHariIni()}|${kegiatan}|${String(nisn).trim()}`;
  const jumlahBaru = (data[key] || 1) + 1;
  data[key] = jumlahBaru;
  localStorage.setItem(STORAGE_KEY_HITUNG_SCAN, JSON.stringify(data));
  return jumlahBaru;
}

// ==========================================
// ANTREAN LOKAL (LOCALSTORAGE) & TOMBOL KIRIM (X)
// ==========================================
function ambilAntrean() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ANTREAN);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function simpanAntrean(list) {
  localStorage.setItem(STORAGE_KEY_ANTREAN, JSON.stringify(list));
  updateTampilanFloating();
}

function tanggalHariIni() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function cekSudahDiAntrean(nisn, kegiatan) {
  const tgl = tanggalHariIni();
  const antrean = ambilAntrean();
  return antrean.some(
    item =>
      item.nisn === String(nisn).trim() &&
      item.kegiatan === kegiatan &&
      item.tanggal === tgl
  );
}

function tambahKeAntrean(nisn, kegiatan, keterangan) {
  const antrean = ambilAntrean();
  antrean.push({
    nisn: String(nisn).trim(),
    kegiatan: kegiatan,
    keterangan: keterangan || "HADIR",
    tanggal: tanggalHariIni(),
    waktu: new Date().toLocaleTimeString("id-ID", { hour12: false })
  });
  simpanAntrean(antrean);
}

function formatTimer(detik) {
  const m = String(Math.floor(detik / 60)).padStart(2, "0");
  const s = String(detik % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function updateTampilanFloating() {
  const antrean = ambilAntrean();
  const jumlah = antrean.length;
  const btn = document.getElementById("btnFloatingKirim");
  const timerEl = document.getElementById("syncTimer");

  if (!btn || !timerEl) return;

  if (isSendingBatch) {
    btn.textContent = "Mengirim...";
    btn.classList.remove("ada-antrean");
    btn.classList.add("sedang-kirim");
    return;
  }

  btn.classList.remove("sedang-kirim");
  btn.textContent = `Kirim (${jumlah})`;

  if (jumlah > 0) {
    btn.classList.add("ada-antrean");
  } else {
    btn.classList.remove("ada-antrean");
    timerEl.classList.remove("show");
  }

  if (sisaDetik > 0 && jumlah > 0) {
    timerEl.textContent = "Auto kirim: " + formatTimer(sisaDetik);
    timerEl.classList.add("show");
  } else {
    timerEl.classList.remove("show");
  }
}

function hentikanTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  sisaDetik = 0;
  updateTampilanFloating();
}

function mulaiTimer10Menit() {
  const antrean = ambilAntrean();
  if (antrean.length === 0) {
    hentikanTimer();
    return;
  }

  if (timerInterval) clearInterval(timerInterval);
  sisaDetik = DURASI_TIMER_DETIK;
  updateTampilanFloating();

  timerInterval = setInterval(() => {
    sisaDetik--;
    if (sisaDetik <= 0) {
      hentikanTimer();
      kirimSemuaAntrean(true);
    } else {
      updateTampilanFloating();
    }
  }, 1000);
}

async function kirimSemuaAntrean(isOtomatis = false) {
  if (isSendingBatch) return;

  const antrean = ambilAntrean();
  const statusDiv = document.getElementById("status");

  if (antrean.length === 0) {
    hentikanTimer();
    if (!isOtomatis && statusDiv) {
      statusDiv.innerHTML = "Tidak ada antrean yang perlu dikirim.";
      statusDiv.style.background = "#eaffdc";
      statusDiv.style.color = "#000000";
    }
    return;
  }

  isSendingBatch = true;
  hentikanTimer();
  updateTampilanFloating();

  if (statusDiv) {
    statusDiv.innerHTML = `Mengirim ${antrean.length} data ke Spreadsheet...`;
    statusDiv.style.background = "#fff3cd";
    statusDiv.style.color = "#856404";
  }

  const perKegiatan = {};
  antrean.forEach(item => {
    if (!perKegiatan[item.kegiatan]) perKegiatan[item.kegiatan] = [];
    perKegiatan[item.kegiatan].push({
      nisn: item.nisn,
      keterangan: item.keterangan
    });
  });

  try {
    const daftarKegiatan = Object.keys(perKegiatan);
    for (const keg of daftarKegiatan) {
      await panggilServer({
        action: "simpanAbsenMassal",
        payload: {
          kegiatan: keg,
          items: perKegiatan[keg]
        }
      });
    }

    simpanAntrean([]);
    hentikanTimer();

    if (statusDiv) {
      statusDiv.innerHTML = `BERHASIL! ${antrean.length} data terkirim ke Spreadsheet.`;
      statusDiv.style.background = "#d4edda";
      statusDiv.style.color = "#155724";
    }
    ucapkanTeks(`Berhasil mengirim ${antrean.length} data absen`);
  } catch (err) {
    if (statusDiv) {
      statusDiv.innerHTML = "Gagal kirim (data tetap aman di HP): " + err.message;
      statusDiv.style.background = "#f8d7da";
      statusDiv.style.color = "#721c24";
    }
  } finally {
    isSendingBatch = false;
    updateTampilanFloating();
  }
}

// ==========================================
// SUARA & POP-UP FOTO
// ==========================================
function formatNamaBicara(nama) {
  if (!nama) return "";
  return String(nama)
    .toLowerCase()
    .replace(/\b\w/g, c => c.toUpperCase())
    .trim();
}

function pilihSuaraIndonesia() {
  if (!("speechSynthesis" in window)) return { voice: null, isMale: false };
  const voices = window.speechSynthesis.getVoices() || [];
  const idVoices = voices.filter(v => v.lang && v.lang.toLowerCase().includes("id"));

  const polaLaki = /male|pria|laki|cowok|ardi|andika|brian|david|rudi|budi/i;
  const maleVoice = idVoices.find(v => polaLaki.test(v.name));

  if (maleVoice) return { voice: maleVoice, isMale: true };
  if (idVoices.length > 0) return { voice: idVoices[0], isMale: false };
  return { voice: null, isMale: false };
}

function ucapkanTeks(teks) {
  if (!teks || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(teks);
    utterance.lang = "id-ID";
    utterance.rate = 0.95;

    const pilihan = pilihSuaraIndonesia();
    if (pilihan.voice) utterance.voice = pilihan.voice;
    utterance.pitch = pilihan.isMale ? 1.0 : 0.78;

    window.speechSynthesis.speak(utterance);
  } catch (e) {}
}

if ("speechSynthesis" in window) {
  window.speechSynthesis.onvoiceschanged = () => {
    window.speechSynthesis.getVoices();
  };
}

function tampilkanPopupScan(nisn, pesan, isBerhasil) {
  const overlay = document.getElementById("popupScan");
  const card = document.getElementById("popupCard");
  const fotoWrap = document.getElementById("popupFotoWrap");
  const namaEl = document.getElementById("popupNama");
  const kelasEl = document.getElementById("popupKelas");
  const statusEl = document.getElementById("popupStatus");

  const nisnBersih = String(nisn).trim();
  const dataSiswa = cacheSiswa[nisnBersih];

  namaEl.textContent = dataSiswa && dataSiswa.nama ? dataSiswa.nama : ("NISN: " + nisnBersih);
  kelasEl.textContent = dataSiswa && dataSiswa.kelas ? dataSiswa.kelas : "";
  statusEl.textContent = pesan;

  if (isBerhasil) card.classList.remove("gagal");
  else card.classList.add("gagal");

  fotoWrap.innerHTML = "";
  const img = document.createElement("img");
  img.src = "foto/" + nisnBersih + ".jpg";
  img.alt = "Foto " + nisnBersih;
  let triedPng = false;
  img.onerror = function() {
    if (!triedPng) {
      triedPng = true;
      img.src = "foto/" + nisnBersih + ".png";
    } else {
      fotoWrap.innerHTML = '<span class="popup-no-foto">NO FOTO</span>';
    }
  };
  fotoWrap.appendChild(img);

  overlay.classList.add("show");
}

function tutupPopupScan() {
  document.getElementById("popupScan").classList.remove("show");
}

// ==========================================
// SCANNER KAMERA & DETEKSI TOMBOL START / STOP
// ==========================================
function hapusTeksSelectCamera() {
  const reader = document.getElementById("reader");
  if (!reader) return;
  const walker = document.createTreeWalker(reader, NodeFilter.SHOW_TEXT, null, false);
  let node;
  while ((node = walker.nextNode())) {
    if (node.parentElement && (node.parentElement.tagName === "OPTION" || node.parentElement.tagName === "SELECT")) {
      continue;
    }
    if (/select camera/i.test(node.nodeValue)) {
      node.nodeValue = "";
    }
  }
}

function pasangListenerTombolKamera() {
  const btnStart = document.getElementById("html5-qrcode-button-camera-start");
  const btnStop = document.getElementById("html5-qrcode-button-camera-stop");

  if (btnStart && !btnStart.dataset.timerBound) {
    btnStart.dataset.timerBound = "1";
    btnStart.addEventListener("click", () => {
      kameraAktif = true;
      hentikanTimer();
    });
  }

  if (btnStop && !btnStop.dataset.timerBound) {
    btnStop.dataset.timerBound = "1";
    btnStop.addEventListener("click", () => {
      kameraAktif = false;
      bersihkanEfek();
      mulaiTimer10Menit();
    });
  }
}

const observer = new MutationObserver(() => {
  hapusTeksSelectCamera();
  pasangListenerTombolKamera();
});

function onScanSuccess(decodedText) {
  if (isProcessingScan) return;
  isProcessingScan = true;
  kameraAktif = true;
  if (scanner) {
    try { scanner.pause(); } catch (e) {}
  }

  hentikanTimer();

  const kegiatan = document.getElementById("kegiatan").value;
  const statusDiv = document.getElementById("status");
  const nisnBersih = String(decodedText).trim();
  const dataSiswa = cacheSiswa[nisnBersih];
  const namaBicara = dataSiswa && dataSiswa.nama ? formatNamaBicara(dataSiswa.nama) : "";

  if (cekSudahDiAntrean(nisnBersih, kegiatan)) {
    const ke = tambahHitungScan(nisnBersih, kegiatan);
    let pesanLayar = `SUDAH ABSEN (${ke}x) - ${kegiatan}`;
    let teksSuara = "";
    let jenisEfek = "boom";

    if (ke >= 2 && ke <= 5) {
      pesanLayar = `STOP! Sudah Absen ${ke}x - ${kegiatan}`;
      teksSuara = namaBicara
        ? `Stop, berhenti ${namaBicara}, kamu sudah absen ${ke} kali`
        : `Stop, berhenti, kamu sudah absen ${ke} kali`;
      jenisEfek = "boom";
    } else if (ke >= 6) {
      pesanLayar = `WOI! Sudah Absen ${ke}x - ${kegiatan}`;
      teksSuara = namaBicara
        ? `Woi, ${namaBicara}, kamu sudah absen ${ke} kali`
        : `Woi, kamu sudah absen ${ke} kali`;
      jenisEfek = "api";
    } else {
      teksSuara = namaBicara ? `Sudah Absen ${namaBicara}` : "Sudah Absen";
    }

    statusDiv.innerHTML = pesanLayar;
    statusDiv.style.background = "#f8d7da";
    statusDiv.style.color = "#721c24";
    ucapkanTeks(teksSuara);
    tampilkanPopupScan(nisnBersih, pesanLayar, false);
    jalankanEfek(jenisEfek);
  } else {
    tambahKeAntrean(nisnBersih, kegiatan, "HADIR");
    const pesan = `TERSIMPAN LOKAL - ${kegiatan}`;
    statusDiv.innerHTML = pesan;
    statusDiv.style.background = "#d4edda";
    statusDiv.style.color = "#155724";
    ucapkanTeks(namaBicara ? `${namaBicara} Berhasil Absen` : "Berhasil Absen");
    tampilkanPopupScan(nisnBersih, pesan, true);
    jalankanEfek("petasan");
  }

  setTimeout(() => {
    tutupPopupScan();
    isProcessingScan = false;
    if (scanner) {
      try { scanner.resume(); } catch (e) {}
    }
    statusDiv.innerHTML = "Siap scan berikutnya...";
    statusDiv.style.background = "#eaffdc";
    statusDiv.style.color = "#000000";
  }, 2500);
}

function startCamera() {
  if (scanner) return;
  const readerEl = document.getElementById("reader");
  observer.observe(readerEl, { childList: true, subtree: true });
  scanner = new Html5QrcodeScanner("reader", { fps: 10, qrbox: 250 });
  scanner.render(onScanSuccess);
  setTimeout(() => {
    hapusTeksSelectCamera();
    pasangListenerTombolKamera();
  }, 300);
}

// ==========================================
// LOGIKA TABEL GRID MANUAL
// ==========================================
function bukaModal() {
  document.getElementById("modalManual").style.display = "block";
  document.getElementById("gridKegiatan").value = document.getElementById("kegiatan").value;

  const selectKelas = document.getElementById("gridKelas");
  selectKelas.innerHTML = '<option value="">Memuat daftar kelas...</option>';

  panggilServer({ action: "getDaftarSiswa" })
    .then(res => {
      const response = res.data || [];
      response.forEach(s => {
        if (s.nisn) cacheSiswa[String(s.nisn).trim()] = s;
      });
      selectKelas.innerHTML = '<option value="">-- Pilih Kelas --</option>';

      const daftarKelas = [...new Set(response.map(s => s.kelas))];
      daftarKelas.sort().forEach(kelas => {
        if (!kelas) return;
        let opt = document.createElement("option");
        opt.value = kelas;
        opt.innerHTML = kelas;
        selectKelas.appendChild(opt);
      });
    })
    .catch(() => {
      selectKelas.innerHTML = '<option value="">Gagal memuat kelas</option>';
    });
}

function tutupModal() {
  document.getElementById("modalManual").style.display = "none";
  document.getElementById("tbodyGridSiswa").innerHTML = '<tr><td colspan="3" style="text-align: center; color: #777;">Silakan pilih kelas terlebih dahulu</td></tr>';
  document.getElementById("gridKelas").value = "";
  document.getElementById("btnSimpanMassal").style.display = "none";
}

function muatTabelGridSiswa() {
  const kelas = document.getElementById("gridKelas").value;
  const kegiatan = document.getElementById("gridKegiatan").value;
  const tbody = document.getElementById("tbodyGridSiswa");
  const btnSimpan = document.getElementById("btnSimpanMassal");

  if (!kelas) {
    tbody.innerHTML = '<tr><td colspan="3" style="text-align: center; color: #777;">Silakan pilih kelas terlebih dahulu</td></tr>';
    btnSimpan.style.display = "none";
    return;
  }

  tbody.innerHTML = '<tr><td colspan="3" style="text-align: center; color: #1a73e8;">Memuat data siswa...</td></tr>';
  btnSimpan.style.display = "none";

  panggilServer({ action: "getSiswaDanAbsenHariIni", kelas: kelas, kegiatan: kegiatan })
    .then(res => {
      if (res.status === "error") {
        tbody.innerHTML = '<tr><td colspan="3" style="text-align: center; color: red;">Error: ' + res.message + '</td></tr>';
        return;
      }

      const siswaList = res.data || [];
      if (siswaList.length === 0) {
        tbody.innerHTML = '<tr><td colspan="3" style="text-align: center; color: #777;">Tidak ada siswa di kelas ini.</td></tr>';
        return;
      }

      tbody.innerHTML = "";
      btnSimpan.style.display = "block";

      siswaList.forEach((siswa, index) => {
        let tr = document.createElement("tr");

        let tdNo = document.createElement("td");
        tdNo.innerHTML = index + 1;
        tr.appendChild(tdNo);

        let tdNama = document.createElement("td");
        tdNama.innerHTML = "<strong>" + siswa.nama + "</strong><br><small style='color:#777;'>NISN: " + siswa.nisn + "</small>";
        tr.appendChild(tdNama);

        let tdStatus = document.createElement("td");
        const sudahAntre = cekSudahDiAntrean(siswa.nisn, kegiatan);

        if (siswa.sudahAbsen || sudahAntre) {
          tr.classList.add("row-sudah-absen");
          const labelStatus = siswa.sudahAbsen ? siswa.statusTerkunci : "Di Antrean";
          tdStatus.innerHTML =
            '<span style="color: #28a745; font-weight: bold;">Sudah Absen (' + labelStatus + ')</span>' +
            '<input type="hidden" class="nisn-input" value="' + siswa.nisn + '">' +
            '<input type="hidden" class="status-input" value="' + labelStatus + '">';
        } else {
          let divOptions = document.createElement("div");
          divOptions.className = "status-options";

          const statusList = ["HADIR", "SAKIT", "IZIN", "HAID", "ALPA", "TERLAMBAT", "TIDAK SHALAT"];
          statusList.forEach(st => {
            let label = document.createElement("label");
            let radio = document.createElement("input");
            radio.type = "radio";
            radio.name = "status_" + siswa.nisn;
            radio.value = st;

            label.appendChild(radio);
            label.append(st.charAt(0) + st.slice(1).toLowerCase());
            divOptions.appendChild(label);
          });

          tdStatus.innerHTML = '<input type="hidden" class="nisn-input" value="' + siswa.nisn + '">';
          tdStatus.appendChild(divOptions);
        }

        tr.appendChild(tdStatus);
        tbody.appendChild(tr);
      });
    });
}

function simpanAbsenGrid() {
  const kegiatan = document.getElementById("gridKegiatan").value;
  const rows = document.querySelectorAll("#tbodyGridSiswa tr");
  let jumlahDitambah = 0;

  rows.forEach(tr => {
    const nisnInput = tr.querySelector(".nisn-input");
    if (!nisnInput) return;

    const nisn = nisnInput.value;
    const statusHidden = tr.querySelector(".status-input");
    if (statusHidden) return;

    const checkedRadio = tr.querySelector('input[name="status_' + nisn + '"]:checked');
    if (checkedRadio && nisn) {
      tambahKeAntrean(nisn, kegiatan, checkedRadio.value);
      jumlahDitambah++;
    }
  });

  const statusDiv = document.getElementById("status");
  tutupModal();

  if (jumlahDitambah === 0) {
    statusDiv.innerHTML = "Belum ada siswa yang dipilih status kehadirannya!";
    statusDiv.style.background = "#fff3cd";
    statusDiv.style.color = "#856404";
    return;
  }

  statusDiv.innerHTML = `${jumlahDitambah} data manual masuk ke antrean lokal.`;
  statusDiv.style.background = "#d4edda";
  statusDiv.style.color = "#155724";
  ucapkanTeks(`${jumlahDitambah} data masuk antrean`);
}

// ==========================================
// INISIALISASI SAAT HALAMAN DIBUKA
// ==========================================
window.addEventListener("load", function() {
  updateTampilanFloating();
  startCamera();
  muatCacheSiswa();
});
