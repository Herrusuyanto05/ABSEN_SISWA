// ==========================================
// LAYAR KUNCI PIN (KODE DISAMARKAN)
// ==========================================
(function() {
  const KUNCI_SIMPAN = "absen_unlocked_v1";
  const _d = [79, 90, 102, 55, 60, 56, 55, 64, 55, 49];

  if (localStorage.getItem(KUNCI_SIMPAN) === "1") return;

  function _cek(input) {
    const asli = _d.map(c => String.fromCharCode(c - 7)).join("");
    return input === asli;
  }

  document.addEventListener("DOMContentLoaded", function() {
    const overlay = document.createElement("div");
    overlay.id = "lockScreen";
    overlay.style.cssText = "position:fixed;inset:0;z-index:99999;background:#29b6f6;display:flex;align-items:center;justify-content:center;padding:16px;";

    overlay.innerHTML = `
      <div style="background:#8cff66;border:4px solid #ffd700;border-radius:14px;padding:24px 18px;width:100%;max-width:340px;text-align:center;box-shadow:0 6px 20px rgba(0,0,0,0.3);font-family:Arial,sans-serif;">
        <h3 style="margin:0 0 8px;color:#000;font-weight:900;">🔒 AKSES TERKUNCI</h3>
        <p style="margin:0 0 14px;font-size:13px;color:#000;font-weight:bold;">Masukkan kode akses untuk membuka Absensi Digital</p>
        <input type="password" id="inputKodeAkses" placeholder="Masukkan kode..." style="width:100%;padding:12px;font-size:16px;border:3px solid #ffd700;border-radius:8px;text-align:center;margin-bottom:10px;box-sizing:border-box;">
        <button type="button" id="btnBukaKunci" style="width:100%;padding:12px;background:#1b5e20;color:#fff;border:3px solid #ffd700;border-radius:8px;font-size:15px;font-weight:bold;cursor:pointer;">BUKA</button>
        <p id="pesanErrorKunci" style="margin:10px 0 0;font-size:13px;color:#d50000;font-weight:bold;display:none;">Kode salah! Coba lagi.</p>
      </div>
    `;
    document.body.appendChild(overlay);

    const inputEl = document.getElementById("inputKodeAkses");
    const btnEl = document.getElementById("btnBukaKunci");
    const errEl = document.getElementById("pesanErrorKunci");

    function prosesBuka() {
      if (_cek(inputEl.value.trim())) {
        localStorage.setItem(KUNCI_SIMPAN, "1");
        overlay.remove();
      } else {
        errEl.style.display = "block";
        inputEl.value = "";
        inputEl.focus();
      }
    }

    btnEl.addEventListener("click", prosesBuka);
    inputEl.addEventListener("keypress", function(e) {
      if (e.key === "Enter") prosesBuka();
    });
  });
})();

const WEB_APP_URL = "https://script.google.com/macros/s/AKfycbwuT9M10_LdHxmJ_3sxKy719NGw2cWW-7mwIm5ewZWtug-v1e2AyackI_vrUX0zfuJt9A/exec";

const STORAGE_KEY_ANTREAN = "absen_digital_antrean_v1";
const STORAGE_KEY_HITUNG_SCAN = "absen_digital_hitung_scan_v1";
const STORAGE_KEY_MASTER_SISWA = "absen_digital_master_siswa_v1";
const DURASI_TIMER_DETIK = 10 * 60; // 10 menit

let cacheSiswa = {};
let scanner = null;
let isProcessingScan = false;
let isSendingBatch = false;
let kameraAktif = false;

let timerInterval = null;
let sisaDetik = 0;

// ==========================================
// GETAR HP (CADANGAN OFFLINE / MODE SENYAP)
// ==========================================
function getarHP(pola) {
  if ("vibrate" in navigator) {
    try {
      navigator.vibrate(pola);
    } catch (e) {}
  }
}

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

function simpanMasterLokal(dataObj) {
  try {
    localStorage.setItem(STORAGE_KEY_MASTER_SISWA, JSON.stringify(dataObj));
  } catch (e) {}
}

function muatMasterDariLokal() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_MASTER_SISWA);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        cacheSiswa = parsed;
      }
    }
  } catch (e) {
    cacheSiswa = {};
  }
}

function muatCacheSiswa() {
  // 1. Langsung muat cadangan dari HP agar siap dipakai walau offline
  muatMasterDariLokal();
  updateTampilanBelumAbsen();

  // 2. Cek ke server di belakang layar; kalau ada data baru/berubah, otomatis perbarui localStorage
  panggilServer({ action: "getDaftarSiswa" })
    .then(res => {
      const list = res.data || [];
      if (list.length === 0) return;

      let adaPerubahan = false;
      list.forEach(s => {
        if (!s.nisn) return;
        const nisn = String(s.nisn).trim();
        const lama = cacheSiswa[nisn];
        if (!lama || lama.nama !== s.nama || lama.kelas !== s.kelas) {
          cacheSiswa[nisn] = s;
          adaPerubahan = true;
        }
      });

      if (adaPerubahan || !localStorage.getItem(STORAGE_KEY_MASTER_SISWA)) {
        simpanMasterLokal(cacheSiswa);
      }
      updateTampilanBelumAbsen();
    })
    .catch(() => {
      // Kalau offline / gagal konek, tetap aman memakai data cadangan di localStorage
    });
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
// DAFTAR BELUM ABSEN (KHUSUS KELAS YANG BARU ABSEN)
// ==========================================
function hitungSiswaBelumAbsen() {
  const kegiatanEl = document.getElementById("kegiatan");
  const kegiatan = kegiatanEl ? kegiatanEl.value : "";
  const tgl = tanggalHariIni();
  const antrean = ambilAntrean().filter(
    item => item.kegiatan === kegiatan && item.tanggal === tgl
  );

  const sudahSet = new Set();
  const kelasAktifSet = new Set();

  antrean.forEach(item => {
    const nisn = String(item.nisn).trim();
    sudahSet.add(nisn);
    const dataSiswa = cacheSiswa[nisn];
    if (dataSiswa && dataSiswa.kelas) {
      kelasAktifSet.add(dataSiswa.kelas);
    }
  });

  const kelasAktif = Array.from(kelasAktifSet).sort();
  if (kelasAktif.length === 0) {
    return { kegiatan, kelasAktif: [], belumList: [] };
  }

  const belumList = Object.values(cacheSiswa)
    .filter(s => s && s.nisn && kelasAktifSet.has(s.kelas) && !sudahSet.has(String(s.nisn).trim()))
    .sort((a, b) => {
      if (a.kelas !== b.kelas) return String(a.kelas).localeCompare(String(b.kelas));
      return String(a.nama || "").localeCompare(String(b.nama || ""));
    });

  return { kegiatan, kelasAktif, belumList };
}

function updateTampilanBelumAbsen() {
  const btn = document.getElementById("btnFloatingBelum");
  if (!btn) return;
  const { belumList } = hitungSiswaBelumAbsen();
  btn.textContent = `Belum (${belumList.length})`;
}

function bukaModalBelumAbsen() {
  const modal = document.getElementById("modalBelumAbsen");
  const labelKeg = document.getElementById("belumAbsenKegiatan");
  const isi = document.getElementById("isiDaftarBelumAbsen");
  if (!modal || !labelKeg || !isi) return;

  const { kegiatan, kelasAktif, belumList } = hitungSiswaBelumAbsen();
  labelKeg.textContent = kegiatan;

  if (Object.keys(cacheSiswa).length === 0) {
    isi.innerHTML = '<p style="color:#666; font-size:13px;">Data master siswa belum tersedia di HP. Silakan sambungkan ke internet sekali untuk mengunduh daftar siswa.</p>';
  } else if (kelasAktif.length === 0) {
    isi.innerHTML = '<p style="color:#666; font-size:13px;">Belum ada siswa yang absen pada kegiatan ini, jadi belum ada kelas yang terdeteksi.</p>';
  } else if (belumList.length === 0) {
    isi.innerHTML = `<p style="color:#155724; font-weight:bold; font-size:14px;">Semua siswa di kelas <strong>${kelasAktif.join(", ")}</strong> sudah absen! 🎉</p>`;
  } else {
    let html = `<p style="font-size:12px; color:#555; margin-top:0;">Kelas terdeteksi: <strong>${kelasAktif.join(", ")}</strong> (${belumList.length} siswa belum absen)</p>`;
    html += '<table><thead><tr><th>No</th><th>Nama Siswa</th><th>Kelas</th></tr></thead><tbody>';
    belumList.forEach((s, idx) => {
      html += `<tr><td>${idx + 1}</td><td><strong>${s.nama || "-"}</strong><br><small style="color:#777;">${s.nisn}</small></td><td>${s.kelas || "-"}</td></tr>`;
    });
    html += '</tbody></table>';
    isi.innerHTML = html;
  }

  modal.style.display = "block";
}

function tutupModalBelumAbsen() {
  const modal = document.getElementById("modalBelumAbsen");
  if (modal) modal.style.display = "none";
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
  updateTampilanBelumAbsen();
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
    localStorage.removeItem(STORAGE_KEY_HITUNG_SCAN); // Reset hitungan scan duplikat setelah berhasil kirim
    hentikanTimer();

    if (statusDiv) {
      statusDiv.innerHTML = `BERHASIL! ${antrean.length} data terkirim ke Spreadsheet.`;
      statusDiv.style.background = "#d4edda";
      statusDiv.style.color = "#155724";
    }
    getarHP([80, 50, 80]);
    ucapkanTeks(`Berhasil mengirim ${antrean.length} data absen`);
  } catch (err) {
    if (statusDiv) {
      statusDiv.innerHTML = "Belum ada sinyal (data tetap aman di HP). Akan dicoba otomatis lagi saat sinyal muncul.";
      statusDiv.style.background = "#f8d7da";
      statusDiv.style.color = "#721c24";
    }
    // Otomatis jadwalkan ulang 10 menit lagi selama masih ada antrean & kamera tidak aktif
    if (!kameraAktif && ambilAntrean().length > 0) {
      mulaiTimer10Menit();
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
    getarHP([100, 80, 100]); // Getar 2x untuk scan duplikat
    ucapkanTeks(teksSuara);
    tampilkanPopupScan(nisnBersih, pesanLayar, false);
    jalankanEfek(jenisEfek);
  } else {
    tambahKeAntrean(nisnBersih, kegiatan, "HADIR");
    const pesan = `TERSIMPAN LOKAL - ${kegiatan}`;
    statusDiv.innerHTML = pesan;
    statusDiv.style.background = "#d4edda";
    statusDiv.style.color = "#155724";
    getarHP(150); // Getar 1x pendek untuk scan berhasil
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
function isiDropdownKelas(selectKelas) {
  selectKelas.innerHTML = '<option value="">-- Pilih Kelas --</option>';
  const daftarKelas = [...new Set(Object.values(cacheSiswa).map(s => s.kelas))];
  daftarKelas.sort().forEach(kelas => {
    if (!kelas) return;
    let opt = document.createElement("option");
    opt.value = kelas;
    opt.innerHTML = kelas;
    selectKelas.appendChild(opt);
  });
}

function bukaModal() {
  document.getElementById("modalManual").style.display = "block";
  document.getElementById("gridKegiatan").value = document.getElementById("kegiatan").value;

  const selectKelas = document.getElementById("gridKelas");
  if (Object.keys(cacheSiswa).length > 0) {
    isiDropdownKelas(selectKelas);
  } else {
    selectKelas.innerHTML = '<option value="">Memuat daftar kelas...</option>';
  }

  panggilServer({ action: "getDaftarSiswa" })
    .then(res => {
      const response = res.data || [];
      let adaPerubahan = false;
      response.forEach(s => {
        if (!s.nisn) return;
        const nisn = String(s.nisn).trim();
        const lama = cacheSiswa[nisn];
        if (!lama || lama.nama !== s.nama || lama.kelas !== s.kelas) {
          cacheSiswa[nisn] = s;
          adaPerubahan = true;
        }
      });
      if (adaPerubahan) {
        simpanMasterLokal(cacheSiswa);
      }
      if (selectKelas.value === "") {
        isiDropdownKelas(selectKelas);
      }
      updateTampilanBelumAbsen();
    })
    .catch(() => {
      if (Object.keys(cacheSiswa).length === 0) {
        selectKelas.innerHTML = '<option value="">Gagal memuat kelas</option>';
      }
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

      renderBarisGridSiswa(siswaList, kegiatan, tbody, btnSimpan);
    })
    .catch(() => {
      // Fallback offline: pakai data master lokal di HP agar tetap bisa absen manual
      const lokalList = Object.values(cacheSiswa)
        .filter(s => s.kelas === kelas)
        .sort((a, b) => String(a.nama || "").localeCompare(String(b.nama || "")))
        .map(s => ({ nisn: s.nisn, nama: s.nama, sudahAbsen: false, statusTerkunci: "" }));

      if (lokalList.length === 0) {
        tbody.innerHTML = '<tr><td colspan="3" style="text-align: center; color: red;">Offline & data kelas belum tersimpan di HP.</td></tr>';
        return;
      }
      renderBarisGridSiswa(lokalList, kegiatan, tbody, btnSimpan);
    });
}

function renderBarisGridSiswa(siswaList, kegiatan, tbody, btnSimpan) {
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
  getarHP(150);
  ucapkanTeks(`${jumlahDitambah} data masuk antrean`);
}

// ==========================================
// OTOMATIS KIRIM SAAT SINYAL KEMBALI (ONLINE)
// ==========================================
window.addEventListener("online", function() {
  if (ambilAntrean().length > 0 && !isSendingBatch) {
    setTimeout(() => {
      if (ambilAntrean().length > 0 && !isSendingBatch) {
        kirimSemuaAntrean(true);
      }
    }, 2000);
  }
});

// ==========================================
// INISIALISASI SAAT HALAMAN DIBUKA + SERVICE WORKER
// ==========================================
window.addEventListener("load", function() {
  updateTampilanFloating();
  updateTampilanBelumAbsen();
  startCamera();
  muatCacheSiswa();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
});
