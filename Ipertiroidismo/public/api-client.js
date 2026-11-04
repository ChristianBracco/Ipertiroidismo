/**
 * API CLIENT - DOSIMETRIA 131I
 * 
 * Gestisce comunicazione con backend SQLite + SSE real-time
 */

const API_BASE = "/api";

// ============================================
// TOAST NOTIFICATIONS
// ============================================

function _ensureToastContainer() {
  let c = document.getElementById("toastContainer");
  if (!c) {
    c = document.createElement("div");
    c.id = "toastContainer";
    c.className = "toast-container";
    document.body.appendChild(c);
  }
  return c;
}

function showToast(message, type, duration) {
  type = type || "info";
  duration = duration || 4000;
  const container = _ensureToastContainer();
  const icons = { info: "🔄", success: "✅", warning: "⚠️" };
  const toast = document.createElement("div");
  toast.className = "toast toast-" + type;
  toast.innerHTML = '<span class="toast-icon">' + (icons[type]||"ℹ️") +
    '</span><span class="toast-message">' + message + '</span>';
  container.appendChild(toast);
  setTimeout(function() {
    toast.classList.add("toast-out");
    setTimeout(function() { toast.remove(); }, 300);
  }, duration);
}

// ============================================
// SSE — aggiornamenti real-time da altri server/utenti
// ============================================

var _sseVersion = 0;
var _pendingLocalNotifications = 0;
var _saveInProgress = false;
var _ignoreSseUntil = 0;

function setupSSE() {
  console.log("[SSE] Connessione a " + API_BASE + "/events ...");
  var sse = new EventSource(API_BASE + "/events");
  sse.onopen = function() {
    console.log("[SSE] ✅ Connesso!");
  };
  sse.onmessage = function(ev) {
    var newVersion = parseInt(ev.data, 10);
    console.log("[SSE] msg ricevuto v=" + newVersion + " (locale=" + _sseVersion + ")");
    if (newVersion <= _sseVersion) return;
    _sseVersion = newVersion;
    // Durante (e subito dopo) un nostro salvataggio ignora le notifiche:
    // il conteggio esatto non e' affidabile (propagate-capsule ne genera altre)
    // e una ricarica a meta' salvataggio sovrascriverebbe il form.
    if (_saveInProgress || Date.now() < _ignoreSseUntil) {
      console.log("[SSE] Ignorato (salvataggio locale in corso)");
      return;
    }
    if (_pendingLocalNotifications > 0) {
      _pendingLocalNotifications--;
      console.log("[SSE] Ignorato (nostra scrittura)");
      return;
    }
    console.log("[SSE] Aggiornamento da altro utente!");
    showToast("Dati aggiornati da un altro utente", "info");
    // Ricarica paziente corrente
    if (CURRENT_PATIENT_ID && !IS_NEW_CASE) {
      loadCase(CURRENT_PATIENT_ID);
    }
    // Ricarica modale pazienti se aperta
    var modal = document.getElementById("patientsModal");
    if (modal && modal.style.display !== "none") {
      if (typeof loadModalPatients === "function") loadModalPatients();
    }
  };
  sse.onerror = function() {
    console.warn("[SSE] Errore/disconnessione, riconnessione automatica...");
  };
}

// ============================================
// STATO APPLICAZIONE
// ============================================

let CURRENT_PATIENT_ID = null;
let IS_NEW_CASE = true;
let LAST_UPDATED_AT = null;

/**
 * Inizializza applicazione
 */
function initApp() {
  setupSSE(); // Attiva aggiornamenti real-time

  const urlParams = new URLSearchParams(window.location.search);
  const patientId = urlParams.get("patient_id");
  
  if (patientId) {
    IS_NEW_CASE = false;
    CURRENT_PATIENT_ID = parseInt(patientId);
    loadCase(CURRENT_PATIENT_ID);
  } else {
    IS_NEW_CASE = true;
    CURRENT_PATIENT_ID = null;
    console.log("[initApp] Nuovo caso");
    // Le tre righe iniziali vengono gia create da script.js.
  }
}

// ============================================
// CARICAMENTO CASO
// ============================================

async function loadCase(id) {
  try {
    const response = await fetch(API_BASE + "/patients/" + id, { cache: "no-store" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();
    console.log("[loadCase] Dati ricevuti:", data);
    populateForm(data);
    LAST_UPDATED_AT = data.patient.updated_at;
  } catch (error) {
    console.error("[loadCase] Errore:", error);
    alert("Errore nel caricamento del caso");
  }
}

function populateForm(data) {
  const { patient, measurements, dosimetry } = data;
  
  if (el.axisUnit) {
    el.axisUnit.checked = (patient.axis_unit === "cm");
    updateAxisPlaceholders();
  }
  if (el.massMethod) {
    el.massMethod.checked = (patient.mass_method === "gold");
    toggleMassMethod();
  }
  
  el.patID.value = patient.patient_id || "";
  el.nome.value = patient.nome || "";
  el.cognome.value = patient.cognome || "";
  el.dob.value = patient.data_nascita || "";
  el.Aadmin.value = patient.attivita_admin_MBq || "";
  el.t0.value = patient.data_ora_admin ? patient.data_ora_admin.slice(0, 16) : "";
  el.patologia.value = patient.patologia || "basedow";
  
  el.L_R.value = patient.L_R || "";
  el.W_R.value = patient.W_R || "";
  el.D_R.value = patient.D_R || "";
  el.Area_R.value = patient.area_R || "";
  el.L_L.value = patient.L_L || "";
  el.W_L.value = patient.W_L || "";
  el.D_L.value = patient.D_L || "";
  el.Area_L.value = patient.area_L || "";
  
  updateMeasureUI();
  updateMass();

  // MISURE
  el.table.innerHTML = "";
  if (measurements && measurements.length > 0) {
    measurements.forEach(m => {
      addRow();
      const row = el.table.lastElementChild;
      row.querySelector(".time-roi").value = m.tempo_roi ? m.tempo_roi.slice(0, 16) : "";
      row.querySelector(".time-std").value = m.tempo_std ? m.tempo_std.slice(0, 16) : "";
      row.querySelector(".thy").value = m.conteggi_target || "";
      row.querySelector(".bg-thy").value = m.fondo_roi || "";
      row.querySelector(".std").value = m.conteggi_std || "";
      row.querySelector(".bg-std").value = m.fondo_std || "";
    });
  } else {
    for (let i = 0; i < 3; i++) addRow();
  }

  // Auto-fill capsula per righe che hanno tempo_roi ma non conteggi_std
  setTimeout(() => { fillMissingCapsuleData(); }, 100);
  
  // DOSIMETRIA
  if (dosimetry) {
    el.Dt.value = dosimetry.dose_target_Gy || "";
    const A_given = document.getElementById("A_given");
    if (A_given) A_given.value = dosimetry.attivita_somministrata_MBq || "";
  }
  
  // AUTO-CALCOLO
  setTimeout(() => {
    const hasValidMeasures = Array.from(el.table.querySelectorAll("tr")).some(row => {
      return row.querySelector(".time-roi")?.value && 
             row.querySelector(".thy")?.value;
    });
    if (hasValidMeasures) {
      console.log("[loadCase] Lancio fitting automatico...");
      runFit();
      setTimeout(() => {
        if (STATE && STATE.d && el.Dt.value) calcTherapy();
        setTimeout(() => {
          const A_given = document.getElementById("A_given");
          if (STATE && STATE.d && A_given && A_given.value) calcolaDose();
        }, 300);
      }, 300);
    }
  }, 200);
  
  updateAreaPlaceholder();
  if (el.Area_R.value) validateArea('R');
  if (el.Area_L.value) validateArea('L');
  console.log("[loadCase] ✅ Caso caricato con successo");
}

// ============================================
// SALVATAGGIO CASO
// ============================================

async function saveCase(options) {
  options = options || {};
  const notify = options.notify !== false;
  const patientData = collectPatientData();
  const measurementsData = collectMeasurementsData();
  
  if (!patientData.patient_id || !patientData.cognome || !patientData.nome) {
    if (notify) alert("Compilare almeno: ID paziente, cognome, nome");
    return false;
  }
  
  if (_saveInProgress) return false; // evita salvataggi concorrenti
  _saveInProgress = true;
  try {

    if (IS_NEW_CASE) {
      await createPatient(patientData, measurementsData);
    } else {
      await updatePatient(CURRENT_PATIENT_ID, patientData, measurementsData);
    }
    
    if (CURRENT_PATIENT_ID && STATE && STATE.d) {
      await saveDosimetryResults();
    }
    
    if (notify) showToast("Caso salvato con successo", "success");
    return true;
    
  } catch (error) {
    console.error("[saveCase] Errore:", error);
    if (notify) showToast("Errore durante il salvataggio", "warning", 5000);
    return false;
  } finally {
    _saveInProgress = false;
    _ignoreSseUntil = Date.now() + 2000;
  }
}

async function createPatient(patientData, measurementsData) {
  const patientResponse = await fetch(API_BASE + "/patients", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patientData),
  });
  if (!patientResponse.ok) {
    const error = await patientResponse.json();
    throw new Error(error.error || "HTTP " + patientResponse.status);
  }
  const result = await patientResponse.json();
  CURRENT_PATIENT_ID = result.id;
  IS_NEW_CASE = false;
  console.log("[createPatient] Paziente creato con ID " + CURRENT_PATIENT_ID);
  await replaceMeasurements(measurementsData);
  window.history.replaceState(null, "", "?patient_id=" + CURRENT_PATIENT_ID);
}

async function updatePatient(id, patientData, measurementsData) {
  if (LAST_UPDATED_AT) {
    const checkResponse = await fetch(API_BASE + "/patients/" + id, { cache: "no-store" });
    if (checkResponse.ok) {
      const current = await checkResponse.json();
      if (current.patient.updated_at !== LAST_UPDATED_AT) {
        const overwrite = confirm(
          "⚠️ ATTENZIONE: questo paziente è stato modificato da un altro utente.\n\n" +
          "Ultimo aggiornamento: " + current.patient.updated_at + "\n\n" +
          "Vuoi sovrascrivere le modifiche dell'altro utente?"
        );
        if (!overwrite) throw new Error("Salvataggio annullato (conflitto)");
      }
    }
  }
  const response = await fetch(API_BASE + "/patients/" + id, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patientData),
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  
  const refreshed = await fetch(API_BASE + "/patients/" + id, { cache: "no-store" });
  if (refreshed.ok) {
    const data = await refreshed.json();
    LAST_UPDATED_AT = data.patient.updated_at;
  }
  console.log("[updatePatient] Paziente " + id + " aggiornato");
  await replaceMeasurements(measurementsData);
}

async function replaceMeasurements(measurements) {
  const response = await fetch(API_BASE + "/patients/" + CURRENT_PATIENT_ID + "/measurements", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ measurements: measurements }),
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  console.log("[replaceMeasurements] " + measurements.length + " misure sincronizzate");

  // Propaga i dati della capsula di riferimento a tutti i pazienti della stessa seduta
  // Per ogni data unica con dati STD validi, propaga
  const datesProcessed = new Set();
  let totalUpdated = 0;
  for (const m of measurements) {
    if (m.tempo_roi && m.conteggi_std != null) {
      const date = m.tempo_roi.slice(0, 10); // YYYY-MM-DD
      if (!datesProcessed.has(date)) {
        datesProcessed.add(date);
        const result = await _propagateCapsuleForDate(date, m.tempo_std, m.conteggi_std, m.fondo_std);
        totalUpdated += result;
      }
    }
  }
  if (totalUpdated > 0) {
    showToast("Capsula propagata a " + totalUpdated + " misure di altri pazienti", "info", 3000);
  }
}

/**
 * Propaga i dati della capsula di riferimento a tutti i pazienti della stessa seduta.
 * @returns {number} numero di misure aggiornate
 */
async function _propagateCapsuleForDate(date, tempo_std, conteggi_std, fondo_std) {
  try {
    const response = await fetch(API_BASE + "/propagate-capsule", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date, tempo_std, conteggi_std, fondo_std }),
    });
    if (!response.ok) {
      console.warn("[propagateCapsule] Errore HTTP:", response.status);
      return 0;
    }
    const result = await response.json();
    if (result.updated > 0) {
      console.log("[propagateCapsule] " + date + ": " + result.updated + " misure aggiornate");
    }
    return result.updated || 0;
  } catch (e) {
    console.warn("[propagateCapsule] Errore:", e);
    return 0;
  }
}

/**
 * Scorre tutte le righe della tabella misure e, per quelle che hanno tempo_roi
 * ma non hanno conteggi_std, cerca la capsula di riferimento nel DB e auto-compila.
 * Utile sia al caricamento del paziente sia come azione manuale (pulsante).
 */
async function fillMissingCapsuleData() {
  const rows = el.table.querySelectorAll("tr");
  const dateCache = {}; // evita lookup ripetuti per la stessa data
  let filled = 0;

  for (const row of rows) {
    const timeRoi = row.querySelector(".time-roi")?.value;
    const stdInput = row.querySelector(".std");
    if (!timeRoi || (stdInput && stdInput.value)) continue; // ha già i dati STD

    const date = timeRoi.slice(0, 10); // YYYY-MM-DD
    if (!date) continue;

    // Lookup con cache
    if (!(date in dateCache)) {
      try {
        const res = await fetch(API_BASE + "/reference-capsule?date=" + encodeURIComponent(date), { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          dateCache[date] = data.found ? data.capsule : null;
        } else {
          dateCache[date] = null;
        }
      } catch {
        dateCache[date] = null;
      }
    }

    const capsule = dateCache[date];
    if (!capsule) continue;

    // Auto-compila
    const timeStd = row.querySelector(".time-std");
    const bgStd = row.querySelector(".bg-std");
    if (timeStd && !timeStd.value && capsule.tempo_std) {
      timeStd.value = capsule.tempo_std.slice(0, 16);
    }
    if (stdInput && capsule.conteggi_std != null) {
      stdInput.value = capsule.conteggi_std;
    }
    if (bgStd && capsule.fondo_std != null) {
      bgStd.value = capsule.fondo_std;
    }
    filled++;
  }

  if (filled > 0) {
    console.log("[fillMissingCapsuleData] Auto-compilate " + filled + " righe con capsula di riferimento");
    showToast("Capsula di riferimento applicata a " + filled + " misure", "success", 3000);
  }
}

// Esponi globalmente per il pulsante UI
window.fillMissingCapsuleData = fillMissingCapsuleData;

async function saveDosimetryResults() {
  if (!CURRENT_PATIENT_ID || !STATE || !STATE.d) return;
  const dosimetryData = {
    Umax: STATE.d.Umax,
    Teff: STATE.d.Teff,
    TIA: STATE.d.TIA,
    massa_gold_g: window.LAST_MASS_GOLD,
    massa_vintage_g: window.LAST_MASS_VINTAGE,
    massa_attiva_g: window.LAST_MASS_ACTIVE,
    dose_target_Gy: parseFloat(el.Dt.value) || null,
    attivita_suggerita_MBq: window.LAST_A_SUGG,
    attivita_somministrata_MBq: parseFloat(document.getElementById("A_given")?.value) || null,
    dose_calcolata_Gy: window.LAST_DOSE_GY,
    formula_simbolica: el.fSym.textContent,
    formula_numerica: el.fNum.textContent,
  };
  const response = await fetch(API_BASE + "/patients/" + CURRENT_PATIENT_ID + "/dosimetry", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dosimetryData),
  });
  if (!response.ok) console.error("[saveDosimetryResults] Errore");
  else console.log("[saveDosimetryResults] OK");
}

// ============================================
// RACCOLTA DATI DA FORM
// ============================================

function collectPatientData() {
  return {
    patient_id: el.patID.value.trim(),
    cognome: el.cognome.value.trim(),
    nome: el.nome.value.trim(),
    data_nascita: el.dob.value || null,
    patologia: el.patologia.value,
    axis_unit: el.axisUnit.checked ? "cm" : "mm",
    mass_method: el.massMethod.checked ? "gold" : "vintage",
    L_R: parseFloat(el.L_R.value) || null,
    W_R: parseFloat(el.W_R.value) || null,
    D_R: parseFloat(el.D_R.value) || null,
    area_R: parseFloat(el.Area_R.value) || null,
    L_L: parseFloat(el.L_L.value) || null,
    W_L: parseFloat(el.W_L.value) || null,
    D_L: parseFloat(el.D_L.value) || null,
    area_L: parseFloat(el.Area_L.value) || null,
    attivita_admin_MBq: parseFloat(el.Aadmin.value) || null,
    data_ora_admin: el.t0.value || null,
  };
}

function collectMeasurementsData() {
  const rows = Array.from(el.table.querySelectorAll("tr"));
  const measurements = [];
  for (const row of rows) {
    const tempoRoi = row.querySelector(".time-roi")?.value;
    const thy = row.querySelector(".thy")?.value;
    if (tempoRoi && thy) {
      measurements.push({
        tempo_roi: tempoRoi,
        tempo_std: row.querySelector(".time-std")?.value || null,
        conteggi_target: parseFloat(thy),
        fondo_roi: parseFloat(row.querySelector(".bg-thy")?.value) || null,
        conteggi_std: parseFloat(row.querySelector(".std")?.value) || null,
        fondo_std: parseFloat(row.querySelector(".bg-std")?.value) || null,
      });
    }
  }
  return measurements;
}

// ============================================
// CHIUSURA SERVER
// ============================================

async function shutdownServer() {
  if (!confirm("⚠️ Vuoi chiudere l'applicazione?\n\nIl database verrà salvato e il server terminato.")) return;
  try {
    const hasPatientData = el.patID.value.trim() || el.cognome.value.trim() || el.nome.value.trim();
    if (hasPatientData && !(await saveCase({ notify: false }))) {
      showToast("Chiusura annullata: impossibile salvare il caso corrente", "warning", 5000);
      return;
    }
    const response = await fetch(API_BASE + "/shutdown", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    });
    if (response.ok) {
      document.body.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100vh;flex-direction:column;font-family:system-ui;color:#e8f0fb;background:#0f1b2a;"><h1 style="font-size:3rem;">✅</h1><h2>Applicazione chiusa correttamente</h2><p style="color:#9bb0c9;">Puoi chiudere questa finestra.</p></div>';
    } else {
      alert("Errore durante la chiusura del server.");
    }
  } catch (error) {
    document.body.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100vh;flex-direction:column;font-family:system-ui;color:#e8f0fb;background:#0f1b2a;"><h1 style="font-size:3rem;">✅</h1><h2>Applicazione chiusa</h2><p style="color:#9bb0c9;">Puoi chiudere questa finestra.</p></div>';
  }
}

// ============================================
// ESPORTA FUNZIONI
// ============================================

window.initApp = initApp;
window.saveCase = saveCase;
window.shutdownServer = shutdownServer;
window.showToast = showToast;
window.ignoreLocalNotifications = count => { _pendingLocalNotifications += count || 1; };
window.IS_NEW_CASE = () => IS_NEW_CASE;
window.CURRENT_PATIENT_ID = () => CURRENT_PATIENT_ID;
