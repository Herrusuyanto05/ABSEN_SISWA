// ==========================================
// 1. LAYAR KUNCI PIN (TETAP UTUH)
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

// ==========================================
// 2. KONFIGURASI & STORAGE OFFLINE (TETAP SAMA)
// ==========================================
const WEB_APP_URL = "https://script.google.com/macros/s/AKfycbwuT9M10_LdHxmJ_3sxKy719NGw2cWW-7mwIm5ewZWtug-v1e2AyackI_vrUX0zfuJt9A/exec";

const STORAGE_KEY_ANTREAN = "absen_digital_antrean_v1";
const STORAGE_KEY_HITUNG_SCAN = "absen_digital_hitung_scan_v1";
const STORAGE_KEY_MASTER_SISWA = "absen_digital_master_siswa_v1";
const STORAGE_KEY_REKAP_RIWAYAT = "absen_digital_rekap_riwayat_v1";
const AUTO_SEND_DELAY_MS = 10 * 60 * 1000; // 10 menit

let cacheSiswa = {};
let scanner = null;
let isProcessingScan = false;
let isSendingBatch = false;
let kameraAktif = false;

let autoSendInterval = null;
let autoSendTargetTime = null;

// Service Worker
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

// ==========================================
// 3. CUSTOM POP-UP CANTIK (PENGGANTI ALERT & CONFIRM)
// ==========================================
function injectPopupStyles() {
  if (document.getElementById("customPopupStyle")) return;
  const style = document.createElement("style");
  style.id = "customPopupStyle";
  style.textContent = `
    .cp-overlay {
      position: fixed; inset: 0; background: rgba(15, 23, 42, 0.55);
      backdrop-filter: blur(4px); display: flex; align-items: center;
      justify-content: center; z-index: 99999; padding: 16px;
      animation: cpFadeIn 0.2s ease;
    }
    .cp-box {
      background: #ffffff; border-radius: 20px; width: 100%; max-width: 340px;
      padding: 22px 20px 18px; text-align: center;
      box-shadow: 0 20px 40px rgba(0,0,0,0.22);
      animation: cpPop 0.22s cubic-bezier(.2,.9,.3,1.2);
      font-family: system-ui, -apple-system, sans-serif;
    }
    .cp-icon {
      width: 56px; height: 56px; border-radius: 50%; margin: 0 auto 12px;
      display: flex; align-items: center; justify-content: center;
      font-size: 28px; font-weight: 800; color: #fff;
    }
    .cp-icon.info { background: linear-gradient(135deg, #0ea5e9, #2563eb); }
    .cp-icon.success { background: linear-gradient(135deg, #22c55e, #16a34a); }
    .cp-icon.warn { background: linear-gradient(135deg, #f43f5e, #dc2626); }
    .cp-title { font-size: 1.08rem; font-weight: 800; color: #0f172a; margin: 0 0 8px; }
    .cp-msg { font-size: 0.9rem; color: #475569; line-height: 1.48; margin: 0 0 18px; white-space: pre-line; text-align: center; }
    .cp-btns { display: flex; gap: 10px; justify-content: center; }
    .cp-btn {
      flex: 1; border: none; border-radius: 12px; padding: 11px 14px;
      font-size: 0.9rem; font-weight: 700; color: #fff; cursor: pointer;
    }
    .cp-btn-blue { background: linear-gradient(135deg, #2563eb, #1d4ed8); }
    .cp-btn-red { background: linear-gradient(135deg, #ef4444, #dc2626); }
    @keyframes cpFadeIn { from { opacity: 0; } to { opacity: 1; } }
    @keyframes cpPop { from { transform: scale(0.85); opacity: 0; } to { transform: scale(1); opacity: 1; } }
  `;
  document.head.appendChild(style);
}

function showPopup({ title = "Informasi", message = "", type = "info", okText = "Oke", cancelText = null }) {
  injectPopupStyles();
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "cp-overlay";
    const iconSymbol = type === "success" ? "✓" : (type === "warn" ? "!" : "ℹ");

    overlay.innerHTML = `
      <div class="cp-box">
        <div class="cp-icon ${type}">${iconSymbol}</div>
        <h3 class="cp-title">${title}</h3>
        <p class="cp-msg">${message}</p>
        <div class="cp-btns">
          ${cancelText ? `<button type="button" class="cp-btn cp-btn-red" data-act="cancel">${cancelText}</button>` : ""}
          <button type="button" class="cp-btn cp-btn-blue" data-act="ok">${okText}</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    const close = (val) => { overlay.remove(); resolve(val); };
    overlay.querySelector('[data-act="ok"]').addEventListener("click", () => close(true));
    const btnCancel = overlay.querySelector('[data-act="cancel"]');
    if (btnCancel) btnCancel.addEventListener("click", () => close(false));
  });
}

// ==========================================
// 4. HELPER, GETAR HP & KOMUNIKASI SERVER
// ==========================================
function getarHP(pola) {
  if ("vibrate" in navigator) {
    try { navigator.vibrate(pola); } catch (e) {}
  }
}

async function panggilServer(payload) {
  const res = await fetch(WEB_APP_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });
  return res.json();
}

function getTodayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function getKegiatanAktif() {
  return document.getElementById("selectKegiatan").value;
}

function getKelasHomeAktif() {
  return (document.getElementById("selectKelasHome").value || "").trim().toUpperCase();
}

function isKegiatanShalat(kegiatan) {
  return kegiatan === "SHALAT DZUHUR" || kegiatan === "SHALAT ASHAR";
}

function isNonMuslim(siswa) {
  const agama = String(siswa.agama || "").trim().toUpperCase();
  return agama !== "" && agama !== "ISLAM";
}

function getStatusListForKegiatan(kegiatan) {
  const list = ["Hadir", "Sakit", "Izin", "Alpa"];
  if (kegiatan === "PIKET HARIAN") list.push("Terlambat");
  if (isKegiatanShalat(kegiatan)) list.push("Haid", "Tidak shalat");
  return list;
}

function setStatus(text, isWarn = false) {
  const el = document.getElementById("statusBar");
  if (!el) return;
  el.textContent = text;
  if (isWarn) el.classList.add("status-warn");
  else el.classList.remove("status-warn");
}

// ==========================================
// 5. DATA MASTER LOKAL & SINKRON SERVER
// ==========================================
function simpanMasterLokal() {
  try {
    localStorage.setItem(STORAGE_KEY_MASTER_SISWA, JSON.stringify(cacheSiswa));
  } catch (e) {}
}

function muatMasterDariLokal() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_MASTER_SISWA);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") cacheSiswa = parsed;
    }
  } catch (e) {
    cacheSiswa = {};
  }
}

function getAllSiswa() {
  return Object.values(cacheSiswa).filter(s => s && s.nisn);
}

function getUniqueKelasList() {
  return [...new Set(
    getAllSiswa()
      .map(s => String(s.kelas || "").trim().toUpperCase())
      .filter(k => k !== "")
  )].sort();
}

function muatCacheSiswa() {
  muatMasterDariLokal();
  populateKelasHomeDropdown();
  updateCounters();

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
          cacheSiswa[nisn] = {
            nisn,
            nama: String(s.nama || "").trim().toUpperCase(),
            kelas: String(s.kelas || "").trim().toUpperCase(),
            jk: lama ? (lama.jk || "") : (s.jk || ""),
            agama: lama ? (lama.agama || "") : (s.agama || "")
          };
          adaPerubahan = true;
        }
      });

      if (adaPerubahan || !localStorage.getItem(STORAGE_KEY_MASTER_SISWA)) {
        simpanMasterLokal();
      }
      populateKelasHomeDropdown();
      updateCounters();
    })
    .catch(() => {
      // Tetap aman offline memakai data lokal
    });
}

// ==========================================
// 6. ANTREAN OFFLINE & RIWAYAT REKAP LOKAL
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
  updateCounters();
}

function getAllRekapData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_REKAP_RIWAYAT);
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

function getAbsenHariIni() {
  const all = getAllRekapData();
  const tgl = getTodayKey();
  if (all[tgl] && Array.isArray(all[tgl])) return all[tgl];

  // Fallback jika ada data lama di antrean hari ini
  return ambilAntrean()
    .filter(a => a.tanggal === tgl)
    .map(a => {
      const s = cacheSiswa[a.nisn] || {};
      return {
        tanggal: a.tanggal,
        jam: a.waktu || "",
        nisn: a.nisn,
        nama: s.nama || `NISN: ${a.nisn}`,
        kelas: s.kelas || "",
        kegiatan: a.kegiatan,
        status: a.keterangan || "HADIR"
      };
    });
}

function saveAbsenHariIni(list) {
  const all = getAllRekapData();
  all[getTodayKey()] = list;
  localStorage.setItem(STORAGE_KEY_REKAP_RIWAYAT, JSON.stringify(all));
}

function cekSudahAbsen(nisn, kegiatan) {
  const nisnStr = String(nisn).trim();
  const tgl = getTodayKey();
  const adaDiAntrean = ambilAntrean().some(
    item => item.nisn === nisnStr && item.kegiatan === kegiatan && item.tanggal === tgl
  );
  if (adaDiAntrean) return true;
  return getAbsenHariIni().some(
    item => String(item.nisn).trim() === nisnStr && item.kegiatan === kegiatan
  );
}

function catatAbsen(nisn, status = "HADIR", kegiatanOverride = null, silent = false) {
  const nisnStr = String(nisn).trim();
  const kegiatan = kegiatanOverride || getKegiatanAktif();
  const siswa = cacheSiswa[nisnStr] || { nisn: nisnStr, nama: `NISN: ${nisnStr}`, kelas: "", jk: "", agama: "" };
  const statusUpper = status.toUpperCase();
  const tgl = getTodayKey();
  const jam = new Date().toLocaleTimeString("id-ID", { hour12: false });

  // Simpan ke antrean offline untuk dikirim ke Google Sheets
  const antrean = ambilAntrean();
  const idxAntre = antrean.findIndex(a => a.nisn === nisnStr && a.kegiatan === kegiatan && a.tanggal === tgl);
  if (idxAntre === -1) {
    antrean.push({ nisn: nisnStr, kegiatan, keterangan: statusUpper, tanggal: tgl, waktu: jam });
    simpanAntrean(antrean);
  }

  // Simpan ke riwayat rekap lokal (untuk Excel & Lihat Rekapan)
  const rekapList = getAbsenHariIni();
  const idxRekap = rekapList.findIndex(r => String(r.nisn).trim() === nisnStr && r.kegiatan === kegiatan);
  if (idxRekap === -1) {
    rekapList.push({
      tanggal: tgl,
      jam,
      nisn: nisnStr,
      nama: siswa.nama,
      kelas: siswa.kelas,
      kegiatan,
      status: statusUpper
    });
    saveAbsenHariIni(rekapList);
  }

  updateCounters();
  if (!silent) {
    setStatus(`${statusUpper}: ${siswa.nama} (${siswa.kelas || "-"}) - ${kegiatan}`);
  }
  return true;
}

// ==========================================
// 7. EFEK ANIMASI PETASAN / BOOM / API (UTUH)
// ==========================================
function bersihkanEfek() {
  const lama = document.getElementById("fxLayer");
  if (lama) lama.remove();
}

function jalankanEfek(jenis) {
  if (!kameraAktif) { bersihkanEfek(); return; }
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
  const key = `${getTodayKey()}|${kegiatan}|${String(nisn).trim()}`;
  const jumlahBaru = (data[key] || 1) + 1;
  data[key] = jumlahBaru;
  localStorage.setItem(STORAGE_KEY_HITUNG_SCAN, JSON.stringify(data));
  return jumlahBaru;
}

// ==========================================
// 8. SUARA & POP-UP FOTO HASIL SCAN
// ==========================================
function formatNamaBicara(nama) {
  if (!nama) return "";
  return String(nama).toLowerCase().replace(/\b\w/g, c => c.toUpperCase()).trim();
}

function ucapkanTeks(teks) {
  if (!teks || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(teks);
    utter.lang = "id-ID";
    utter.rate = 0.98;
    const voices = window.speechSynthesis.getVoices() || [];
    const idVoice = voices.find(v => v.lang && v.lang.toLowerCase().includes("id"));
    if (idVoice) utter.voice = idVoice;
    window.speechSynthesis.speak(utter);
  } catch (e) {}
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
// 9. AUTO-KIRIM 10 MENIT & KIRIM KE SHEETS
// ==========================================
function stopAutoSendTimer() {
  if (autoSendInterval) {
    clearInterval(autoSendInterval);
    autoSendInterval = null;
  }
  autoSendTargetTime = null;
  const badge = document.getElementById("countdownTimer");
  if (badge) badge.classList.add("hidden");
}

function updateAutoSendUI() {
  if (!autoSendTargetTime) return;
  const badge = document.getElementById("countdownTimer");
  if (!badge) return;

  const sisaMs = autoSendTargetTime - Date.now();
  if (sisaMs <= 0) {
    stopAutoSendTimer();
    kirimKeSheets(true);
    return;
  }
  const totalDetik = Math.ceil(sisaMs / 1000);
  const menit = String(Math.floor(totalDetik / 60)).padStart(2, "0");
  const detik = String(totalDetik % 60).padStart(2, "0");
  badge.textContent = `Auto-kirim: ${menit}:${detik}`;
  badge.classList.remove("hidden");
}

function startAutoSendTimer() {
  stopAutoSendTimer();
  if (ambilAntrean().length === 0) return;
  autoSendTargetTime = Date.now() + AUTO_SEND_DELAY_MS;
  updateAutoSendUI();
  autoSendInterval = setInterval(updateAutoSendUI, 1000);
}

async function kirimKeSheets(isAuto = false) {
  if (isSendingBatch) return;
  const antrean = ambilAntrean();

  if (antrean.length === 0) {
    if (!isAuto) {
      await showPopup({
        title: "Belum Ada Antrean",
        message: "Tidak ada data antrean baru yang perlu dikirim ke Google Sheets.",
        type: "info",
        okText: "Oke"
      });
    }
    return;
  }

  if (!isAuto) {
    const jadi = await showPopup({
      title: "Kirim ke Google Sheets?",
      message: `Kirim ${antrean.length} data absen dari antrean ke Google Sheets?\n\nData yang sudah ada tidak akan ganda.`,
      type: "info",
      okText: "Kirim",
      cancelText: "Batal"
    });
    if (!jadi) return;
  }

  stopAutoSendTimer();
  isSendingBatch = true;
  const btn = document.getElementById("btnKirimSheets");
  const textAsli = btn ? btn.textContent : "KIRIM";
  if (btn) { btn.disabled = true; btn.textContent = "MENGIRIM..."; }
  setStatus(isAuto ? "Auto-kirim: mengirim antrean ke Sheets..." : "Mengirim antrean ke Sheets...");

  const perKegiatan = {};
  antrean.forEach(item => {
    if (!perKegiatan[item.kegiatan]) perKegiatan[item.kegiatan] = [];
    perKegiatan[item.kegiatan].push({
      nisn: item.nisn,
      keterangan: item.keterangan,
      jam: item.waktu || ""
    });
  });

  try {
    for (const keg of Object.keys(perKegiatan)) {
      await panggilServer({
        action: "simpanAbsenMassal",
        payload: { kegiatan: keg, items: perKegiatan[keg] }
      });
    }
    simpanAntrean([]);
    localStorage.removeItem(STORAGE_KEY_HITUNG_SCAN);
    setStatus(`BERHASIL! ${antrean.length} data terkirim ke Google Sheets ✓`);
    getarHP([80, 50, 80]);
    ucapkanTeks(`Berhasil mengirim ${antrean.length} data absen`);
    if (!isAuto) {
      await showPopup({
        title: "Berhasil Dikirim!",
        message: `${antrean.length} data absen berhasil dikirim ke Google Sheets.`,
        type: "success",
        okText: "Oke"
      });
    }
  } catch (err) {
    setStatus("Belum ada sinyal (data tetap aman di HP).", true);
    if (!isAuto) {
      await showPopup({
        title: "Belum Terkirim",
        message: "Pastikan ada koneksi internet. Data tetap aman tersimpan di HP dan akan dikirim otomatis saat online.",
        type: "warn",
        okText: "Tutup"
      });
    }
    if (!kameraAktif && ambilAntrean().length > 0) startAutoSendTimer();
  } finally {
    isSendingBatch = false;
    if (btn) { btn.disabled = false; btn.textContent = textAsli; }
  }
}

window.addEventListener("online", () => {
  if (ambilAntrean().length > 0 && !isSendingBatch) {
    setTimeout(() => {
      if (ambilAntrean().length > 0 && !isSendingBatch) kirimKeSheets(true);
    }, 2000);
  }
});

// ==========================================
// 10. SCANNER QR / BARCODE + FILTER KELAS
// ==========================================
function hapusTeksSelectCamera() {
  const reader = document.getElementById("reader");
  if (!reader) return;
  const walker = document.createTreeWalker(reader, NodeFilter.SHOW_TEXT, null, false);
  let node;
  while ((node = walker.nextNode())) {
    if (node.parentElement && (node.parentElement.tagName === "OPTION" || node.parentElement.tagName === "SELECT")) continue;
    if (/select camera/i.test(node.nodeValue)) node.nodeValue = "";
  }
}

function pasangListenerTombolKamera() {
  const btnStart = document.getElementById("html5-qrcode-button-camera-start");
  const btnStop = document.getElementById("html5-qrcode-button-camera-stop");

  if (btnStart && !btnStart.dataset.timerBound) {
    btnStart.dataset.timerBound = "1";
    btnStart.addEventListener("click", () => { kameraAktif = true; stopAutoSendTimer(); });
  }
  if (btnStop && !btnStop.dataset.timerBound) {
    btnStop.dataset.timerBound = "1";
    btnStop.addEventListener("click", () => { kameraAktif = false; bersihkanEfek(); startAutoSendTimer(); });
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
  if (scanner) { try { scanner.pause(); } catch (e) {} }
  stopAutoSendTimer();

  const kegiatan = getKegiatanAktif();
  const kelasHome = getKelasHomeAktif();
  const nisnBersih = String(decodedText).trim();
  const dataSiswa = cacheSiswa[nisnBersih];
  const namaTampil = dataSiswa && dataSiswa.nama ? dataSiswa.nama : nisnBersih;
  const namaBicara = dataSiswa && dataSiswa.nama ? formatNamaBicara(dataSiswa.nama) : "";
  const kelasSiswa = dataSiswa ? String(dataSiswa.kelas || "").trim().toUpperCase() : "";

  // FILTER KELAS: Jika memilih 1 kelas tertentu (bukan "Semua Kelas") dan kelas siswa berbeda -> TOLAK
  if (kelasHome !== "" && dataSiswa && kelasSiswa !== kelasHome) {
    const pesanTolak = `${namaTampil} kamu bukan anggota ${kelasHome}`;
    setStatus(pesanTolak, true);
    getarHP([120, 60, 120]);
    ucapkanTeks(`${namaBicara || nisnBersih} kamu bukan anggota ${kelasHome}`);
    tampilkanPopupScan(nisnBersih, pesanTolak, false);
    jalankanEfek("boom");
  } else if (cekSudahAbsen(nisnBersih, kegiatan)) {
    const ke = tambahHitungScan(nisnBersih, kegiatan);
    let pesanLayar = `SUDAH ABSEN (${ke}x) - ${kegiatan}`;
    let teksSuara = "";
    let jenisEfek = "boom";

    if (ke >= 2 && ke <= 5) {
      pesanLayar = `STOP! Sudah Absen ${ke}x - ${kegiatan}`;
      teksSuara = namaBicara ? `Stop, berhenti ${namaBicara}, kamu sudah absen ${ke} kali` : `Stop, berhenti, kamu sudah absen ${ke} kali`;
      jenisEfek = "boom";
    } else if (ke >= 6) {
      pesanLayar = `WOI! Sudah Absen ${ke}x - ${kegiatan}`;
      teksSuara = namaBicara ? `Woi, ${namaBicara}, kamu sudah absen ${ke} kali` : `Woi, kamu sudah absen ${ke} kali`;
      jenisEfek = "api";
    } else {
      teksSuara = namaBicara ? `Sudah Absen ${namaBicara}` : "Sudah Absen";
    }

    setStatus(pesanLayar, true);
    getarHP([100, 80, 100]);
    ucapkanTeks(teksSuara);
    tampilkanPopupScan(nisnBersih, pesanLayar, false);
    jalankanEfek(jenisEfek);
  } else {
    catatAbsen(nisnBersih, "HADIR", kegiatan, false);
    const pesan = `TERSIMPAN LOKAL - ${kegiatan}`;
    setStatus(pesan, false);
    getarHP(150);
    ucapkanTeks(namaBicara ? `${namaBicara} Berhasil Absen` : "Berhasil Absen");
    tampilkanPopupScan(nisnBersih, pesan, true);
    jalankanEfek("petasan");
  }

  setTimeout(() => {
    tutupPopupScan();
    isProcessingScan = false;
    if (scanner) { try { scanner.resume(); } catch (e) {} }
    setStatus("Menunggu hasil scan...", false);
  }, 2500);
}

function startCamera() {
  if (scanner) return;
  const readerEl = document.getElementById("reader");
  if (!readerEl) return;
  observer.observe(readerEl, { childList: true, subtree: true });
  scanner = new Html5QrcodeScanner("reader", { fps: 10, qrbox: 250 });
  scanner.render(onScanSuccess);
  setTimeout(() => { hapusTeksSelectCamera(); pasangListenerTombolKamera(); }, 300);
}

// ==========================================
// 11. DROPDOWN KELAS & COUNTERS
// ==========================================
function populateKelasHomeDropdown() {
  const kelasSet = getUniqueKelasList();
  const select = document.getElementById("selectKelasHome");
  if (!select) return;
  const prevVal = (select.value || "").trim().toUpperCase();
  select.innerHTML = '<option value="">Semua Kelas</option>';

  kelasSet.forEach(k => {
    const opt = document.createElement("option");
    opt.value = k;
    opt.textContent = k;
    select.appendChild(opt);
  });
  select.value = (prevVal && kelasSet.includes(prevVal)) ? prevVal : "";
}

function populateKelasDropdownById(id, defaultLabel = "-- Pilih Kelas --") {
  const kelasSet = getUniqueKelasList();
  const select = document.getElementById(id);
  if (!select) return;
  const prevVal = (select.value || "").trim().toUpperCase();
  select.innerHTML = `<option value="">${defaultLabel}</option>`;
  kelasSet.forEach(k => {
    const opt = document.createElement("option");
    opt.value = k;
    opt.textContent = k;
    select.appendChild(opt);
  });
  if (prevVal && kelasSet.includes(prevVal)) select.value = prevVal;
}

function updateCounters() {
  const siswaList = getAllSiswa();
  const absenList = getAbsenHariIni();
  const kegiatan = getKegiatanAktif();
  const kelasHome = getKelasHomeAktif();
  const isShalat = isKegiatanShalat(kegiatan);

  const nisnSudah = new Set(absenList.filter(a => a.kegiatan === kegiatan).map(a => String(a.nisn).trim()));
  const filteredSiswa = siswaList.filter(s => {
    const kelasSiswa = String(s.kelas || "").trim().toUpperCase();
    if (kelasHome && kelasSiswa !== kelasHome) return false;
    if (isShalat && isNonMuslim(s)) return false;
    return true;
  });

  const elBelum = document.getElementById("countBelum");
  const elRekap = document.getElementById("countRekap");
  if (elBelum) elBelum.textContent = filteredSiswa.filter(s => !nisnSudah.has(String(s.nisn).trim())).length;
  if (elRekap) elRekap.textContent = absenList.length;
}

// ==========================================
// 12. MODAL 1: INPUT MANUAL (TABEL GRID)
// ==========================================
function renderManualTable(kelas) {
  const tbody = document.getElementById("tbodyManualGrid");
  tbody.innerHTML = "";
  if (!kelas) return;

  const kegiatan = document.getElementById("selectKegiatanGrid").value;
  const statuses = getStatusListForKegiatan(kegiatan);
  const isShalat = isKegiatanShalat(kegiatan);

  const siswaList = getAllSiswa()
    .filter(s => String(s.kelas || "").trim().toUpperCase() === kelas)
    .sort((a, b) => a.nama.localeCompare(b.nama));

  const absenList = getAbsenHariIni().filter(a => a.kegiatan === kegiatan);
  const mapSudah = {};
  absenList.forEach(a => { mapSudah[String(a.nisn).trim()] = a; });

  siswaList.forEach((s, idx) => {
    const rec = mapSudah[String(s.nisn).trim()];
    const savedStatus = rec ? String(rec.status).toUpperCase() : "";
    const nonMuslimDisabled = isShalat && isNonMuslim(s);
    const alreadySavedLocked = Boolean(rec);
    const isLocked = nonMuslimDisabled || alreadySavedLocked;

    const tr = document.createElement("tr");
    if (nonMuslimDisabled) tr.classList.add("row-nonmuslim");
    else if (alreadySavedLocked) tr.classList.add("row-saved");

    const radiosHtml = statuses.map(st => {
      const isChecked = savedStatus === st.toUpperCase();
      return `
        <label class="radio-pill ${isChecked ? "selected" : ""}" style="${isLocked ? "opacity:0.65; cursor:not-allowed;" : ""}">
          <input type="radio" name="status_${s.nisn}" value="${st}" data-nisn="${s.nisn}" ${isChecked ? "checked" : ""} ${isLocked ? "disabled" : ""} />
          <span>${st}</span>
        </label>
      `;
    }).join("");

    tr.innerHTML = `
      <td class="td-no">${idx + 1}</td>
      <td class="td-nama">
        <strong>${s.nama}</strong>
        <small>NISN: ${s.nisn}${s.jk ? ` • ${s.jk}` : ""}${s.agama ? ` • ${s.agama}` : ""}</small>
        ${nonMuslimDisabled ? '<span class="badge-nonmuslim">Non-Muslim</span>' : (rec ? `<span class="badge-tercatat">✓ ${rec.status} (${rec.jam})</span>` : "")}
      </td>
      <td class="td-status"><div class="radio-group">${radiosHtml}</div></td>
    `;
    tbody.appendChild(tr);
  });

  tbody.querySelectorAll('input[type="radio"]:not(:disabled)').forEach(radio => {
    radio.addEventListener("change", e => {
      const group = e.target.closest(".radio-group");
      group.querySelectorAll(".radio-pill").forEach(lbl => lbl.classList.remove("selected"));
      e.target.closest(".radio-pill").classList.add("selected");
    });
  });
}

// ==========================================
// 13. MODAL 2 (DATA), MODAL 3 (BELUM), MODAL 4 (REKAP)
// ==========================================
function renderSiswaData() {
  const selectedKelas = (document.getElementById("selectKelasData").value || "").trim().toUpperCase();
  const container = document.getElementById("listSiswaData");
  container.innerHTML = "";

  if (!selectedKelas) {
    container.innerHTML = '<small style="color:#64748b;">Pilih kelas terlebih dahulu untuk melihat data siswa.</small>';
    return;
  }

  const list = getAllSiswa()
    .filter(s => String(s.kelas || "").trim().toUpperCase() === selectedKelas)
    .sort((a, b) => a.nama.localeCompare(b.nama));

  if (list.length === 0) {
    container.innerHTML = '<small style="color:#64748b;">Tidak ada siswa di kelas ini.</small>';
    return;
  }

  list.forEach(s => {
    const item = document.createElement("div");
    item.className = "list-item";
    item.innerHTML = `
      <div>
        <strong>${s.nama}</strong>
        <small>${s.nisn} • ${s.kelas}${s.jk ? ` • ${s.jk}` : ""}${s.agama ? ` • ${s.agama}` : ""}</small>
      </div>
      <div style="display:flex; gap:4px;">
        <button class="btn-sm btn-amber" data-edit="${s.nisn}">Edit</button>
        <button class="btn-sm btn-red" data-del="${s.nisn}">×</button>
      </div>
    `;
    container.appendChild(item);
  });

  container.querySelectorAll("[data-edit]").forEach(btn => {
    btn.addEventListener("click", () => {
      const siswa = cacheSiswa[btn.getAttribute("data-edit")];
      if (!siswa) return;
      document.getElementById("editSiswaNisn").value = siswa.nisn;
      document.getElementById("editSiswaNisnShow").value = siswa.nisn;
      document.getElementById("editSiswaNama").value = siswa.nama;
      document.getElementById("editSiswaKelas").value = siswa.kelas;
      document.getElementById("editSiswaJk").value = siswa.jk || "";
      document.getElementById("editSiswaAgama").value = siswa.agama || "";
      document.getElementById("modalEditSiswa").classList.remove("hidden");
    });
  });

  container.querySelectorAll("[data-del]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const nisn = btn.getAttribute("data-del");
      const yakin = await showPopup({
        title: "Hapus Siswa?",
        message: `Hapus siswa dengan NISN ${nisn} dari aplikasi?`,
        type: "warn",
        okText: "Hapus",
        cancelText: "Batal"
      });
      if (yakin) {
        delete cacheSiswa[nisn];
        simpanMasterLokal();
        populateKelasHomeDropdown();
        populateKelasDropdownById("selectKelasData");
        renderSiswaData();
        updateCounters();
      }
    });
  });
}

function renderBelum() {
  const siswaList = getAllSiswa();
  const absenList = getAbsenHariIni();
  const kegiatan = getKegiatanAktif();
  const kelasHome = getKelasHomeAktif();
  const isShalat = isKegiatanShalat(kegiatan);
  const nisnSudah = new Set(absenList.filter(a => a.kegiatan === kegiatan).map(a => String(a.nisn).trim()));

  const belumList = siswaList.filter(s => {
    const kelasSiswa = String(s.kelas || "").trim().toUpperCase();
    if (kelasHome && kelasSiswa !== kelasHome) return false;
    if (isShalat && isNonMuslim(s)) return false;
    return !nisnSudah.has(String(s.nisn).trim());
  });

  const container = document.getElementById("listBelum");
  container.innerHTML = `<div style="font-size:0.8rem; font-weight:700; color:#14532d; margin-bottom:6px;">Kegiatan: ${kegiatan} | Kelas: ${kelasHome || "Semua Kelas"}</div>`;

  if (belumList.length === 0) {
    container.innerHTML += '<small style="color:#16a34a;">Semua siswa sudah absen (atau belum ada data master).</small>';
    return;
  }

  belumList.forEach(s => {
    const item = document.createElement("div");
    item.className = "list-item";
    item.innerHTML = `
      <div><strong>${s.nama}</strong><small>${s.nisn} • ${s.kelas}</small></div>
      <button class="btn-sm btn-green" data-hadir-belum="${s.nisn}">Hadir</button>
    `;
    container.appendChild(item);
  });

  container.querySelectorAll("[data-hadir-belum]").forEach(btn => {
    btn.addEventListener("click", () => {
      catatAbsen(btn.getAttribute("data-hadir-belum"), "HADIR");
      renderBelum();
    });
  });
}

function renderRekap() {
  const list = getAbsenHariIni();
  const selectedKelas = (document.getElementById("selectKelasRekap").value || "").trim().toUpperCase();
  const keyword = (document.getElementById("searchRekap").value || "").trim().toUpperCase();
  const container = document.getElementById("listRekap");
  container.innerHTML = "";

  if (!selectedKelas) {
    container.innerHTML = '<small style="color:#64748b;">Pilih kelas terlebih dahulu untuk menampilkan data rekap.</small>';
    return;
  }

  const filtered = list
    .map((a, idx) => ({ ...a, originalIndex: idx }))
    .filter(a => {
      if (String(a.kelas || "").trim().toUpperCase() !== selectedKelas) return false;
      if (keyword && !String(a.nama || "").toUpperCase().includes(keyword)) return false;
      return true;
    });

  if (filtered.length === 0) {
    container.innerHTML = '<small style="color:#64748b;">Tidak ada data absen yang cocok.</small>';
    return;
  }

  filtered.forEach(a => {
    const item = document.createElement("div");
    item.className = "list-item";
    item.innerHTML = `
      <div><strong>${a.nama}</strong><small>${a.kelas} • ${a.kegiatan} • <b>${a.status}</b></small></div>
      <div style="display:flex; align-items:center; gap:6px;">
        <span style="font-size:0.78rem; font-weight:700; color:#16a34a;">${a.jam}</span>
        <button class="btn-sm btn-amber" data-edit-absen="${a.originalIndex}" style="padding:5px 8px;">Edit</button>
      </div>
    `;
    container.appendChild(item);
  });

  container.querySelectorAll("[data-edit-absen]").forEach(btn => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.getAttribute("data-edit-absen"));
      const rec = list[idx];
      if (!rec) return;

      document.getElementById("editAbsenIndex").value = idx;
      document.getElementById("editAbsenInfo").textContent = `${rec.nama} (${rec.kelas}) — ${rec.kegiatan}`;

      const select = document.getElementById("editAbsenStatus");
      select.innerHTML = "";
      getStatusListForKegiatan(rec.kegiatan).forEach(st => {
        const opt = document.createElement("option");
        opt.value = st.toUpperCase();
        opt.textContent = st.toUpperCase();
        if (st.toUpperCase() === String(rec.status).toUpperCase()) opt.selected = true;
        select.appendChild(opt);
      });
      document.getElementById("modalEditAbsen").classList.remove("hidden");
    });
  });
}

// ==========================================
// 14. EXPORT EXCEL & LIHAT REKAPAN (TABEL)
// ==========================================
const NAMA_BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

function getNamaBulanFromDate(dateStr) {
  const parts = String(dateStr).split("-");
  return parts.length === 3 ? (NAMA_BULAN[parseInt(parts[1], 10) - 1] || "") : "";
}

function formatDateDMY(dateStr) {
  const parts = String(dateStr).split("-");
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : dateStr;
}

function statusToCode(status) {
  const s = String(status || "").toUpperCase();
  if (s === "HADIR") return "H";
  if (s === "SAKIT") return "S";
  if (s === "IZIN") return "I";
  if (s === "ALPA") return "A";
  if (s === "TERLAMBAT") return "T";
  if (s === "HAID") return "HAID";
  if (s === "TIDAK SHALAT") return "TS";
  return s;
}

function getAllAbsenRecords() {
  const allData = getAllRekapData();
  const out = [];
  Object.keys(allData).sort().forEach(tgl => {
    (allData[tgl] || []).forEach(r => out.push({ ...r, tanggal: r.tanggal || tgl }));
  });
  return out;
}

function renderTabelRekapanPopup() {
  const wrap = document.getElementById("excelTableWrap");
  const kelas = (document.getElementById("selectKelasRekapan").value || "").trim().toUpperCase();
  const kegiatan = document.getElementById("selectKegiatanRekapan").value;

  if (!kelas) { wrap.innerHTML = '<small style="color:#64748b; padding:12px; display:block;">Belum ada data kelas.</small>'; return; }

  const siswaList = getAllSiswa()
    .filter(s => String(s.kelas || "").trim().toUpperCase() === kelas)
    .sort((a, b) => a.nama.localeCompare(b.nama));
  const allRecords = getAllAbsenRecords().filter(r => String(r.kelas || "").trim().toUpperCase() === kelas && r.kegiatan === kegiatan);

  let html = '<table class="excel-table"><thead><tr><th>NO</th><th>NISN</th><th class="col-nama-left">NAMA</th>';
  if (kegiatan === "MATEMATIKA") {
    const mtkDates = [...new Set(allRecords.map(r => r.tanggal))].sort();
    const maxP = Math.max(10, mtkDates.length);
    for (let i = 1; i <= maxP; i++) html += `<th>P${i}</th>`;
    html += "</tr></thead><tbody>";
    siswaList.forEach((s, idx) => {
      html += `<tr><td>${idx + 1}</td><td>${s.nisn}</td><td class="col-nama-left">${s.nama}</td>`;
      for (let i = 0; i < maxP; i++) {
        const tgl = mtkDates[i];
        const rec = tgl ? allRecords.find(r => r.nisn === s.nisn && r.tanggal === tgl) : null;
        html += `<td>${rec ? `${statusToCode(rec.status)} ${formatDateDMY(tgl)}` : ""}</td>`;
      }
      html += "</tr>";
    });
  } else {
    const isShalat = isKegiatanShalat(kegiatan);
    const bulanSet = new Set(allRecords.map(r => getNamaBulanFromDate(r.tanggal)).filter(Boolean));
    const bulanList = bulanSet.size > 0 ? NAMA_BULAN.filter(b => bulanSet.has(b)) : [NAMA_BULAN[new Date().getMonth()]];
    html += "<th>BULAN</th>";
    for (let d = 1; d <= 31; d++) html += `<th>${d}</th>`;
    html += isShalat ? "<th>L/P</th><th>H</th><th>S</th><th>I</th><th>A</th><th>HAID</th><th>TS</th>" : "<th>L/P</th><th>H</th><th>S</th><th>I</th><th>A</th><th>T</th>";
    html += "</tr></thead><tbody>";
    let no = 1;
    bulanList.forEach(bulan => {
      siswaList.forEach(s => {
        let h = 0, sk = 0, iz = 0, a = 0, t = 0, haid = 0, ts = 0, daysHtml = "";
        for (let d = 1; d <= 31; d++) {
          const dayStr = String(d).padStart(2, "0");
          const rec = allRecords.find(r => r.nisn === s.nisn && getNamaBulanFromDate(r.tanggal) === bulan && String(r.tanggal).endsWith(`-${dayStr}`));
          if (rec) {
            const st = String(rec.status).toUpperCase();
            if (st === "HADIR") h++; else if (st === "SAKIT") sk++; else if (st === "IZIN") iz++; else if (st === "ALPA") a++; else if (st === "TERLAMBAT") t++; else if (st === "HAID") haid++; else if (st === "TIDAK SHALAT") ts++;
            daysHtml += `<td>${statusToCode(st)}</td>`;
          } else daysHtml += "<td></td>";
        }
        html += `<tr><td>${no++}</td><td>${s.nisn}</td><td class="col-nama-left">${s.nama}</td><td>${bulan}</td>${daysHtml}`;
        html += isShalat ? `<td>${s.jk || ""}</td><td>${h}</td><td>${sk}</td><td>${iz}</td><td>${a}</td><td>${haid}</td><td>${ts}</td></tr>` : `<td>${s.jk || ""}</td><td>${h}</td><td>${sk}</td><td>${iz}</td><td>${a}</td><td>${t}</td></tr>`;
      });
    });
  }
  html += "</tbody></table>";
  wrap.innerHTML = html;
}

async function downloadExcelRekap() {
  if (typeof XLSX === "undefined") {
    await showPopup({ title: "Excel Belum Siap", message: "Library Excel (SheetJS) belum termuat. Cek koneksi internet.", type: "warn", okText: "Tutup" });
    return;
  }
  const siswaList = getAllSiswa().sort((a, b) => (a.kelas || "").localeCompare(b.kelas || "") || a.nama.localeCompare(b.nama));
  const allRecords = getAllAbsenRecords();
  const wb = XLSX.utils.book_new();

  const masterRows = [["NISN", "NAMA", "KELAS", "L/P", "AGAMA"]];
  siswaList.forEach(s => masterRows.push([s.nisn, s.nama, s.kelas || "", s.jk || "", s.agama || ""]));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(masterRows), "MASTER SISWA");

  const hasilRows = [["TANGGAL", "JAM", "NISN", "NAMA", "KELAS", "KEGIATAN", "STATUS"]];
  allRecords.forEach(r => hasilRows.push([r.tanggal, r.jam, r.nisn, r.nama, r.kelas, r.kegiatan, r.status]));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(hasilRows), "HASIL ABSEN");

  XLSX.writeFile(wb, `ABSEN_BARCODE_${getTodayKey()}.xlsx`);
}

async function clearAppCacheAndReload() {
  const yakin = await showPopup({
    title: "Hapus Cache Aplikasi?",
    message: "Muat ulang aplikasi versi terbaru?\n\nData siswa dan rekap absen TIDAK akan terhapus.",
    type: "info",
    okText: "Muat Ulang",
    cancelText: "Batal"
  });
  if (!yakin) return;
  try {
    if ("caches" in window) {
      const names = await caches.keys();
      await Promise.all(names.map(name => caches.delete(name)));
    }
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(reg => reg.unregister()));
    }
    window.location.replace(`${window.location.href.split("?")[0]}?update=${Date.now()}`);
  } catch (err) {
    window.location.reload(true);
  }
}

// ==========================================
// 15. INISIALISASI & EVENT LISTENERS
// ==========================================
document.addEventListener("DOMContentLoaded", () => {
  muatCacheSiswa();
  startCamera();

  document.getElementById("selectKegiatan").addEventListener("change", () => {
    updateCounters();
    setStatus(`Pilih kegiatan: ${getKegiatanAktif()}`);
  });
  document.getElementById("selectKelasHome").addEventListener("change", () => {
    updateCounters();
    setStatus(`Filter kelas: ${getKelasHomeAktif() || "Semua Kelas"}`);
  });

  document.getElementById("btnKirimSheets").addEventListener("click", () => kirimKeSheets(false));
  document.getElementById("btnClearCache").addEventListener("click", clearAppCacheAndReload);
  document.getElementById("btnExportExcel").addEventListener("click", downloadExcelRekap);
  document.getElementById("btnExportExcel2").addEventListener("click", downloadExcelRekap);

  document.getElementById("btnInfo").addEventListener("click", async () => {
    await showPopup({
      title: "Panduan Aplikasi",
      message: "• Pilih Kegiatan & Kelas (Semua Kelas atau 1 kelas tertentu).\n• KIRIM: Kirim antrean absen ke Google Sheets.\n• DATA: Import CSV, Lihat Rekapan, Download Excel, Backup/Restore, Hapus Cache & Edit Data.\n• INPUT MANUAL: Tabel Grid (siswa sudah absen terkunci).\n• Rekap: Filter kelas, cari nama, & Edit status.",
      type: "info",
      okText: "Mengerti"
    });
  });

  // Modal 1: Input Manual
  document.getElementById("btnOpenManual").addEventListener("click", () => {
    document.getElementById("selectKegiatanGrid").value = getKegiatanAktif();
    populateKelasDropdownById("selectKelasGrid", "-- Pilih Kelas --");
    const kelasHome = getKelasHomeAktif();
    if (kelasHome) {
      document.getElementById("selectKelasGrid").value = kelasHome;
      renderManualTable(kelasHome);
    }
    document.getElementById("modalManual").classList.remove("hidden");
  });
  document.getElementById("selectKegiatanGrid").addEventListener("change", () => renderManualTable(document.getElementById("selectKelasGrid").value));
  document.getElementById("selectKelasGrid").addEventListener("change", e => renderManualTable(e.target.value));

  document.getElementById("btnSaveGrid").addEventListener("click", async () => {
    const checkedRadios = Array.from(document.querySelectorAll('#tbodyManualGrid input[type="radio"]:checked:not(:disabled)'));
    if (checkedRadios.length === 0) {
      await showPopup({ title: "Belum Ada Pilihan", message: "Pilih status kehadiran terlebih dahulu.", type: "info", okText: "Oke" });
      return;
    }
    const kegiatan = document.getElementById("selectKegiatanGrid").value;
    checkedRadios.forEach(radio => catatAbsen(radio.getAttribute("data-nisn"), radio.value, kegiatan, true));
    renderManualTable(document.getElementById("selectKelasGrid").value);
    updateCounters();
    await showPopup({ title: "Berhasil Disimpan!", message: `${checkedRadios.length} data absen baru masuk ke antrean.`, type: "success", okText: "Oke" });
  });

  // Modal 2: DATA
  document.getElementById("btnData").addEventListener("click", () => {
    populateKelasDropdownById("selectKelasData");
    renderSiswaData();
    document.getElementById("modalData").classList.remove("hidden");
  });
  document.getElementById("selectKelasData").addEventListener("change", renderSiswaData);

  // Modal 3: Belum
  document.getElementById("btnBelum").addEventListener("click", () => {
    renderBelum();
    document.getElementById("modalBelum").classList.remove("hidden");
  });

  // Modal 4: Rekap
  document.getElementById("btnRekap").addEventListener("click", () => {
    populateKelasDropdownById("selectKelasRekap");
    document.getElementById("searchRekap").value = "";
    renderRekap();
    document.getElementById("modalRekap").classList.remove("hidden");
  });
  document.getElementById("selectKelasRekap").addEventListener("change", renderRekap);
  document.getElementById("searchRekap").addEventListener("input", renderRekap);

  // Modal 7: Lihat Rekapan
  document.getElementById("btnLihatRekapan").addEventListener("click", () => {
    populateKelasDropdownById("selectKelasRekapan", "-- Pilih Kelas --");
    const kelasHome = getKelasHomeAktif();
    if (kelasHome) document.getElementById("selectKelasRekapan").value = kelasHome;
    document.getElementById("selectKegiatanRekapan").value = getKegiatanAktif();
    renderTabelRekapanPopup();
    document.getElementById("modalLihatRekapan").classList.remove("hidden");
  });
  document.getElementById("selectKelasRekapan").addEventListener("change", renderTabelRekapanPopup);
  document.getElementById("selectKegiatanRekapan").addEventListener("change", renderTabelRekapanPopup);

  // Tutup modal
  document.querySelectorAll("[data-close]").forEach(btn => {
    btn.addEventListener("click", () => document.getElementById(btn.dataset.close).classList.add("hidden"));
  });

  // Tambah siswa manual
  document.getElementById("formAddSiswa").addEventListener("submit", async e => {
    e.preventDefault();
    const nisn = document.getElementById("inputNisn").value.trim();
    const nama = document.getElementById("inputNama").value.trim().toUpperCase();
    const kelas = document.getElementById("inputKelas").value.trim().toUpperCase();
    if (!nisn || !nama) return;
    cacheSiswa[nisn] = { nisn, nama, kelas, jk: "", agama: "" };
    simpanMasterLokal();
    e.target.reset();
    populateKelasHomeDropdown();
    populateKelasDropdownById("selectKelasData");
    document.getElementById("selectKelasData").value = kelas;
    renderSiswaData();
    updateCounters();
    await showPopup({ title: "Berhasil Ditambahkan!", message: `Siswa ${nama} (${kelas}) tersimpan.`, type: "success", okText: "Oke" });
  });

  // Edit siswa
  document.getElementById("formEditSiswa").addEventListener("submit", async e => {
    e.preventDefault();
    const nisn = document.getElementById("editSiswaNisn").value;
    if (!cacheSiswa[nisn]) return;
    cacheSiswa[nisn].nama = document.getElementById("editSiswaNama").value.trim().toUpperCase();
    cacheSiswa[nisn].kelas = document.getElementById("editSiswaKelas").value.trim().toUpperCase();
    cacheSiswa[nisn].jk = document.getElementById("editSiswaJk").value;
    cacheSiswa[nisn].agama = document.getElementById("editSiswaAgama").value;
    simpanMasterLokal();
    document.getElementById("modalEditSiswa").classList.add("hidden");
    populateKelasHomeDropdown();
    populateKelasDropdownById("selectKelasData");
    renderSiswaData();
    updateCounters();
    await showPopup({ title: "Data Diperbarui!", message: `Data ${cacheSiswa[nisn].nama} berhasil disimpan.`, type: "success", okText: "Oke" });
  });

  // Edit status absen
  document.getElementById("formEditAbsen").addEventListener("submit", e => {
    e.preventDefault();
    const idx = Number(document.getElementById("editAbsenIndex").value);
    const newStatus = document.getElementById("editAbsenStatus").value;
    const list = getAbsenHariIni();
    if (!list[idx]) return;
    list[idx].status = newStatus;
    list[idx].jam = new Date().toLocaleTimeString("id-ID", { hour12: false });
    saveAbsenHariIni(list);
    document.getElementById("modalEditAbsen").classList.add("hidden");
    renderRekap();
    updateCounters();
  });

  // Import CSV
  document.getElementById("csvInput").addEventListener("change", async e => {
    const file = e.target.files[0];
    if (!file) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter(l => l.trim() !== "");
    let count = 0;
    for (let i = 0; i < lines.length; i++) {
      const cols = lines[i].split(/[;,]/).map(c => c.trim().replace(/^"|"$/g, ""));
      if (cols.length < 2) continue;
      if (i === 0 && cols[0].toUpperCase().includes("NISN")) continue;
      const nisn = cols[0];
      cacheSiswa[nisn] = {
        nisn,
        nama: cols[1].toUpperCase(),
        kelas: (cols[2] || "").toUpperCase(),
        jk: (cols[3] || "").toUpperCase(),
        agama: (cols[4] || "").toUpperCase()
      };
      count++;
    }
    simpanMasterLokal();
    populateKelasHomeDropdown();
    populateKelasDropdownById("selectKelasData");
    renderSiswaData();
    updateCounters();
    await showPopup({ title: "Import CSV Selesai!", message: `Berhasil mengimport ${count} data siswa.`, type: "success", okText: "Oke" });
    e.target.value = "";
  });

  // Reset hari ini
  document.getElementById("btnClearAbsen").addEventListener("click", async () => {
    const yakin = await showPopup({
      title: "Hapus Rekap Hari Ini?",
      message: "Yakin hapus semua rekap absen & antrean hari ini di HP?",
      type: "warn",
      okText: "Hapus",
      cancelText: "Batal"
    });
    if (yakin) {
      saveAbsenHariIni([]);
      simpanAntrean([]);
      stopAutoSendTimer();
      renderRekap();
      updateCounters();
    }
  });

  // Backup JSON
  document.getElementById("btnBackupJson").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(getAllSiswa(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `BACKUP_SISWA_${getTodayKey()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  });

  // Restore JSON
  document.getElementById("restoreJsonInput").addEventListener("change", async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const list = JSON.parse(await file.text());
      list.forEach(s => { if (s.nisn && s.nama) cacheSiswa[s.nisn] = s; });
      simpanMasterLokal();
      populateKelasHomeDropdown();
      populateKelasDropdownById("selectKelasData");
      renderSiswaData();
      updateCounters();
      await showPopup({ title: "Restore Berhasil!", message: `Berhasil restore ${list.length} data siswa.`, type: "success", okText: "Oke" });
    } catch (err) {
      await showPopup({ title: "File Tidak Valid", message: "Pastikan file backup JSON benar.", type: "warn", okText: "Tutup" });
    } finally {
      e.target.value = "";
    }
  });
});
