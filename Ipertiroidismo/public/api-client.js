/**
 * API CLIENT - DOSIMETRIA 131I
 * 
 * Gestisce comunicazione con backend SQLite
 * Sostituisce il salvataggio/caricamento JSON locale
 */

const API_BASE = "/api";

// ============================================
// STATO APPLICAZIONE
// ============================================

let CURRENT_PATIENT_ID = null;  // ID database del paziente corrente
let IS_NEW_CASE = true;          // Flag nuovo caso vs modifica esistente
let LAST_UPDATED_AT = null;      // Timestamp ultimo aggiornamento (per conflitti multi-utente)

/**
 * Inizializza applicazione
 * Controlla URL per patient_id (caso esistente)
 */
function initApp() {
  const urlParams = new URLSearchParams(window.location.search);
  const patientId = urlParams.get("patient_id");
  
  if (patientId) {
    // Caso esistente - carica dati
    IS_NEW_CASE = false;
    CURRENT_PATIENT_ID = parseInt(patientId);
    loadCase(CURRENT_PATIENT_ID);
  } else {
    // Nuovo caso
    IS_NEW_CASE = true;
    CURRENT_PATIENT_ID = null;
    console.log("[initApp] Nuovo caso");
    
    // Aggiungi 3 righe misure vuote
   if (!CURRENT_PATIENT_ID) {
  for (let i = 0; i < 3; i++) addRow();
}		
  }
}

// ============================================
// CARICAMENTO CASO
// ============================================

/**
 * Carica caso esistente dal database
 */
async function loadCase(id) {
  try {
    const response = await fetch(`${API_BASE}/patients/${id}`);
    
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    
    const data = await response.json();
    console.log("[loadCase] Dati ricevuti:", data);
    
    populateForm(data);
    LAST_UPDATED_AT = data.patient.updated_at;
  } catch (error) {
    console.error("[loadCase] Errore:", error);
    alert("Errore nel caricamento del caso");
  }
}

/**
 * Popola form con dati paziente
 */
function populateForm(data) {
  const { patient, measurements, dosimetry } = data;
  
  // =====================
  // CONFIGURAZIONE
  // =====================
  if (el.axisUnit) {
    el.axisUnit.checked = (patient.axis_unit === "cm");
    updateAxisPlaceholders();
  }
  
  if (el.massMethod) {
    el.massMethod.checked = (patient.mass_method === "gold");
    toggleMassMethod();
  }
  
  // =====================
  // DATI PAZIENTE
  // =====================
  el.patID.value = patient.patient_id || "";
  el.nome.value = patient.nome || "";
  el.cognome.value = patient.cognome || "";
  el.dob.value = patient.data_nascita || "";
  
  el.Aadmin.value = patient.attivita_admin_MBq || "";
  el.t0.value = patient.data_ora_admin ? patient.data_ora_admin.slice(0, 16) : "";
  
  el.patologia.value = patient.patologia || "basedow";
  
  // Assi lobi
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
  
  // =====================
  // MISURE
  // =====================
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
    // Nessuna misura - aggiungi 3 righe vuote
    for (let i = 0; i < 3; i++) addRow();
  }
  
  // =====================
  // DOSIMETRIA
  // =====================
  if (dosimetry) {
    el.Dt.value = dosimetry.dose_target_Gy || "";
    const A_given = document.getElementById("A_given");
    if (A_given) A_given.value = dosimetry.attivita_somministrata_MBq || "";
  }
  
  // =====================
  // AUTO-CALCOLO
  // =====================
  setTimeout(() => {
    const hasValidMeasures = Array.from(el.table.querySelectorAll("tr")).some(row => {
      return row.querySelector(".time-roi")?.value && 
             row.querySelector(".thy")?.value;
    });
    
    if (hasValidMeasures) {
      console.log("[loadCase] Lancio fitting automatico...");
      runFit();
      
      setTimeout(() => {
        if (STATE && STATE.d && el.Dt.value) {
          calcTherapy();
        }
        
        setTimeout(() => {
          const A_given = document.getElementById("A_given");
          if (STATE && STATE.d && A_given && A_given.value) {
            calcolaDose();
          }
        }, 300);
      }, 300);
    }
  }, 200);
  
  // Aggiorna placeholder e validazione aree
  updateAreaPlaceholder();
  if (el.Area_R.value) validateArea('R');
  if (el.Area_L.value) validateArea('L');
  
  console.log("[loadCase] ✅ Caso caricato con successo");
}

// ============================================
// SALVATAGGIO CASO
// ============================================

/**
 * Salva caso (nuovo o aggiornamento)
 */
async function saveCase() {
  // Raccogli dati da form
  const patientData = collectPatientData();
  const measurementsData = collectMeasurementsData();
  
  // Validazione base
  if (!patientData.patient_id || !patientData.cognome || !patientData.nome) {
    alert("Compilare almeno: ID paziente, cognome, nome");
    return;
  }
  
  try {
    if (IS_NEW_CASE) {
      // Crea nuovo paziente
      await createPatient(patientData, measurementsData);
    } else {
      // Aggiorna paziente esistente
      await updatePatient(CURRENT_PATIENT_ID, patientData, measurementsData);
    }
    
    // Salva risultati dosimetrici se presenti
    if (CURRENT_PATIENT_ID && STATE && STATE.d) {
      await saveDosimetryResults();
    }
    
    alert("✅ Caso salvato con successo!");
    
  } catch (error) {
    console.error("[saveCase] Errore:", error);
    alert("Errore durante il salvataggio del caso");
  }
}

/**
 * Crea nuovo paziente
 */
async function createPatient(patientData, measurementsData) {
  // Crea paziente
  const patientResponse = await fetch(`${API_BASE}/patients`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patientData),
  });
  
  if (!patientResponse.ok) {
    const error = await patientResponse.json();
    throw new Error(error.error || `HTTP ${patientResponse.status}`);
  }
  
  const result = await patientResponse.json();
  CURRENT_PATIENT_ID = result.id;
  IS_NEW_CASE = false;
  
  console.log(`[createPatient] Paziente creato con ID ${CURRENT_PATIENT_ID}`);
  
  // Salva misure
  if (measurementsData.length > 0) {
    await saveMeasurements(measurementsData);
  }
  
  // Aggiorna URL
  window.history.replaceState(null, "", `?patient_id=${CURRENT_PATIENT_ID}`);
}

/**
 * Aggiorna paziente esistente
 */
async function updatePatient(id, patientData, measurementsData) {
  // Controllo conflitti: verifica se qualcun altro ha modificato il paziente
  if (LAST_UPDATED_AT) {
    const checkResponse = await fetch(`${API_BASE}/patients/${id}`);
    if (checkResponse.ok) {
      const current = await checkResponse.json();
      if (current.patient.updated_at !== LAST_UPDATED_AT) {
        const overwrite = confirm(
          "⚠️ ATTENZIONE: questo paziente è stato modificato da un altro utente.\n\n" +
          `Ultimo aggiornamento: ${current.patient.updated_at}\n\n` +
          "Vuoi sovrascrivere le modifiche dell'altro utente?"
        );
        if (!overwrite) {
          throw new Error("Salvataggio annullato dall'utente (conflitto)");
        }
      }
    }
  }

  // Aggiorna dati paziente
  const response = await fetch(`${API_BASE}/patients/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patientData),
  });
  
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  
  // Aggiorna timestamp locale
  const refreshed = await fetch(`${API_BASE}/patients/${id}`);
  if (refreshed.ok) {
    const data = await refreshed.json();
    LAST_UPDATED_AT = data.patient.updated_at;
  }

  console.log(`[updatePatient] Paziente ${id} aggiornato`);
  
  // Salva nuove misure
  if (measurementsData.length > 0) {
    await saveMeasurements(measurementsData);
  }
}

/**
 * Salva misure
 */
async function saveMeasurements(measurements) {
  for (const m of measurements) {
    const response = await fetch(`${API_BASE}/patients/${CURRENT_PATIENT_ID}/measurements`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(m),
    });
    
    if (!response.ok) {
      console.error("[saveMeasurements] Errore salvataggio misura:", m);
    }
  }
  
  console.log(`[saveMeasurements] ${measurements.length} misure salvate`);
}

/**
 * Salva risultati dosimetrici
 */
async function saveDosimetryResults() {
  if (!CURRENT_PATIENT_ID || !STATE || !STATE.d) {
    return;
  }
  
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
  
  const response = await fetch(`${API_BASE}/patients/${CURRENT_PATIENT_ID}/dosimetry`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dosimetryData),
  });
  
  if (!response.ok) {
    console.error("[saveDosimetryResults] Errore salvataggio dosimetria");
  } else {
    console.log("[saveDosimetryResults] Risultati dosimetrici salvati");
  }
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
    
    // Salva solo misure con almeno tempo e conteggi target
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

/**
 * Chiude il server (salva DB e termina processo)
 */
async function shutdownServer() {
  if (!confirm("⚠️ Vuoi chiudere l'applicazione?\n\nIl database verrà salvato e il server terminato.")) {
    return;
  }

  try {
    const response = await fetch(`${API_BASE}/shutdown`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    });

    if (response.ok) {
      document.body.innerHTML = `
        <div style="display:flex; align-items:center; justify-content:center; height:100vh; flex-direction:column; font-family:system-ui; color:#e8f0fb; background:#0f1b2a;">
          <h1 style="font-size:3rem;">✅</h1>
          <h2>Applicazione chiusa correttamente</h2>
          <p style="color:#9bb0c9;">Il database è stato salvato. Puoi chiudere questa finestra.</p>
        </div>
      `;
    } else {
      alert("Errore durante la chiusura del server.");
    }
  } catch (error) {
    // Se il fetch fallisce, probabilmente il server si è già chiuso
    document.body.innerHTML = `
      <div style="display:flex; align-items:center; justify-content:center; height:100vh; flex-direction:column; font-family:system-ui; color:#e8f0fb; background:#0f1b2a;">
        <h1 style="font-size:3rem;">✅</h1>
        <h2>Applicazione chiusa</h2>
        <p style="color:#9bb0c9;">Puoi chiudere questa finestra.</p>
      </div>
    `;
  }
}

// ============================================
// ESPORTA FUNZIONI
// ============================================

window.initApp = initApp;
window.saveCase = saveCase;
window.shutdownServer = shutdownServer;
window.IS_NEW_CASE = () => IS_NEW_CASE;
window.CURRENT_PATIENT_ID = () => CURRENT_PATIENT_ID;
