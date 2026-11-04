// =======================
// DOM BINDING
// =======================

const $ = id => document.getElementById(id);

const el = {
  patID: $("patID"), nome: $("nome"), cognome: $("cognome"), dob: $("dob"),
  Aadmin: $("Aadmin"), t0: $("t0"),
  patologia: $("patologia"),
  axisUnit: $("axisUnit"),
  massMethod: $("massMethod"),
  L_R:$("L_R"), W_R:$("W_R"), D_R:$("D_R"),
  L_L:$("L_L"), W_L:$("W_L"), D_L:$("D_L"),
  Area_R: $("Area_R"), Area_L: $("Area_L"),
  leftLobe: $("leftLobe"),
  areaRow_R: $("areaRow_R"), areaRow_L: $("areaRow_L"),
  m0: $("m0"),
  m0_gold: $("m0_gold"), m0_vintage: $("m0_vintage"),
  Umax: $("Umax"), Teff: $("Teff"), TIA: $("TIA"), Tmax: $("Tmax"),
  Dt: $("Dt"), Asugg: $("Asugg"),
  fSym: $("formulaSymbol"), fNum: $("formulaNumeric"),
  table: $("measureTable"),
  canvas: $("fitChart")
};

// =======================
// COSTANTI DOSIMETRICHE
// =======================
/**
 * Fattore di correzione per volume ellissoide (formula a 3 assi)
 * Shabana et al., "Measuring Thyroid Gland Volume", AJR 2006
 */
const ELLIPSOID_FACTOR = 0.529;

/**
 * Fattore per calcolo massa da scintigrafia planare (formula a 2 assi)
 * Dottorini et al., "Trattamento radiometabolico dell'ipertiroidismo"
 * AIMN/SIE/AIFM, Febbraio 2005, Allegato 3, pag. 25
 * Formula: V = (π/6) × L × W²
 * Con densità 1.06 g/mL: m = L × W² × 1.06 × π/6
 */
const DOTTORINI_FACTOR = 1.06 * Math.PI / 6;  // ≈ 0.555

/**
 * Fattore per calcolo massa empirico vintage da area misurata su scintigrafia
 * Formula da Excel: m [g] = (L_dx × Area_dx + L_sin × Area_sin) × 0.321 / 1000
 * Dove Area è misurata direttamente sull'immagine scintigrafica planare
 */
const VINTAGE_FACTOR = 0.321 / 1000;  // = 0.000321

/**
 * Densità del tessuto tiroideo per formula ellissoide 3D
 * Valore di compromesso da letteratura (range 1.05-1.17 g/mL)
 */
const THYROID_DENSITY = 1.05;  // g/mL

const T12_I131_H = 8.04 * 24; // ore
const LAMBDA_I131 = Math.log(2) / T12_I131_H;

// =======================
// UTILS
// =======================
const num = v => { const x=parseFloat(v); return isNaN(x)?null:x; };

function deltaHours(t1, t2) {
  return (t1 - t2) / 3600000; // ms → h
}

const LOGOS = {
  mauriziano: {
    left: "logo-mauriziano.jpg",
    right: null
  },
  sanluigi: {
    left: "logo-sanluigi.png",
    right: null
  }
};

//=================================================
// Funzione per calcolare area ellisse dagli assi
//=================================================
function calcAreaEllisse(asse1, asse2, unitaMisura) {
  if (!asse1 || !asse2) return null;
  
  // Converti in cm se necessario
  let L = parseFloat(asse1);
  let W = parseFloat(asse2);
  
  if (unitaMisura === 'mm') {
    L = L / 10;
    W = W / 10;
  }
  
  // Area = π × (L/2) × (W/2) = π × L × W / 4
  const area = Math.PI * L * W / 4;
  return area;
}

//=========================================================================
// Funzione per aggiornare placeholder area (coerente con unità selezionata)
//=========================================================================

function updateAreaPlaceholder() {
  const isCm = document.getElementById('axisUnit').checked;
  const unitaAssi = isCm ? 'cm' : 'mm';
  const unitaArea = isCm ? 'cm²' : 'mm²';

  function aggiorna(idL, idW, idArea, esempio) {
    const L = document.getElementById(idL).value;
    const W = document.getElementById(idW).value;
    if (!L || !W) {
      document.getElementById(idArea).placeholder = esempio;
      return;
    }

    // ⚠️ calcAreaEllisse ritorna SEMPRE cm²
    const area_cm2 = calcAreaEllisse(L, W, unitaAssi);

    // 👉 conversione per UI
    const areaUI = isCm
      ? area_cm2          // cm²
      : area_cm2 * 100;   // mm²

    document.getElementById(idArea).placeholder =
      `calc: ${areaUI.toFixed(1)} ${unitaArea}`;
  }

  aggiorna('L_R', 'W_R', 'Area_R', 'es. 350');
  aggiorna('L_L', 'W_L', 'Area_L', 'es. 320');
}



//===========================================
// Funzione per validare compatibilità area
//===========================================
function validateArea(lobo) {
  const isCm = document.getElementById('axisUnit').checked;

  const inputArea = document.getElementById(`Area_${lobo}`);
  const L = document.getElementById(`L_${lobo}`).value;
  const W = document.getElementById(`W_${lobo}`).value;
  const areaInserita = parseFloat(inputArea.value);

  if (!areaInserita || !L || !W) {
    inputArea.style.borderColor = '#d97706';
    inputArea.style.backgroundColor = 'white';
    inputArea.style.color = 'black';
    inputArea.title = '';
    return;
  }

  // ⚠️ calcAreaEllisse restituisce SEMPRE cm²
  let areaCalcolata_cm2 = calcAreaEllisse(L, W, isCm ? 'cm' : 'mm');

  // 👉 riporta l’area calcolata nell’unità dell’utente
  let areaCalcolata = isCm
    ? areaCalcolata_cm2          // cm² → cm²
    : areaCalcolata_cm2 * 100;   // cm² → mm²

  const unitaArea = isCm ? 'cm²' : 'mm²';

  const differenzaPerc =
    Math.abs((areaInserita - areaCalcolata) / areaCalcolata * 100);

  if (differenzaPerc <= 10) {
    inputArea.style.borderColor = '#16a34a';
    inputArea.style.backgroundColor = '#f0fdf4';
    inputArea.style.color = '#166534';
    inputArea.title =
      `✓ Ottimo! Diff: ${differenzaPerc.toFixed(1)}% ` +
      `(calc: ${areaCalcolata.toFixed(1)} ${unitaArea})`;

  } else if (differenzaPerc <= 20) {
    inputArea.style.borderColor = '#ca8a04';
    inputArea.style.backgroundColor = '#fefce8';
    inputArea.style.color = '#854d0e';
    inputArea.title =
      `⚠️ Borderline: ${differenzaPerc.toFixed(1)}% ` +
      `(calc: ${areaCalcolata.toFixed(1)} ${unitaArea})`;

  } else {
    inputArea.style.borderColor = '#dc2626';
    inputArea.style.backgroundColor = '#fef2f2';
    inputArea.style.color = '#991b1b';
    inputArea.title =
      `❌ Discrepanza ${differenzaPerc.toFixed(1)}% ` +
      `(calc: ${areaCalcolata.toFixed(1)} ${unitaArea})`;
  }
}



// =======================
// STATO GLOBALE
// =======================
let STATE = null;


// =======================
// UI LOBI
// =======================
function toggleLobes(){
  updateMeasureUI();
}

// =======================
// GESTIONE METODO MASSA
// =======================
/**
 * Gestisce il cambio tra metodo Gold Standard e Vintage
 * Mostra/nasconde i campi per l'inserimento delle aree misurate
 */
function toggleMassMethod() {
  const isGold = el.massMethod ? el.massMethod.checked : true;
   
  const displayArea = isGold ? "none" : "";
  if (el.areaRow_R) el.areaRow_R.style.display = displayArea;
  if (el.areaRow_L) el.areaRow_L.style.display = displayArea;
  
  console.log(`[toggleMassMethod] Metodo: ${isGold ? 'Gold Standard (3D)' : 'Empirico (Vintage)'}`);
  
  updateMass();
  
  // ✅ AGGIUNTO: Auto-refresh calcoli quando cambia metodo
  if (STATE && STATE.d) {
    console.log("[toggleMassMethod] Ricalcolo automatico attività e dose...");
    
    // Ricalcola attività se c'è dose target
    if (el.Dt && el.Dt.value) {
      calcTherapy();
    }
    
    // Ricalcola dose se c'è attività somministrata
    const A_given = document.getElementById("A_given");
    if (A_given && A_given.value) {
      calcolaDose();
    }
  }
}

// =======================
// PATOLOGIA
// =======================
function autoPatologia(){
  const hasR = el.L_R.value || el.W_R.value;
  const hasL = el.L_L.value || el.W_L.value;
  let p = "—";
  if(hasR && hasL) p = "Basedow";
  else if(hasR || hasL) p = "Nodulo";
  el.patologiaLabel.textContent = p;
  console.log("[autoPatologia] Rilevato tipo:", p);
  return p;
}

// =======================
// MASSA TIROIDEA
// =======================

/**
 * Calcola la massa di un lobo tiroideo con metodo GOLD STANDARD (ellissoide 3D)
 * 
 * METODO 3 ASSI (Ecografia con profondità D disponibile):
 *   V [mL] = 0.529 × L × W × D
 *   m [g] = V × 1.05
 *   Riferimento: Shabana et al., AJR 2006
 * 
 * METODO 2 ASSI (Scintigrafia planare, solo L e W):
 *   m [g] = L × W² × 1.06 × π/6 ≈ L × W² × 0.555
 *   Riferimento: Dottorini et al., AIMN 2005, Allegato 3, pag. 25
 * 
 * @param {number} L - Lunghezza (asse cranio-caudale) [cm o mm]
 * @param {number} W - Larghezza (asse medio-laterale) [cm o mm]
 * @param {number} D - Profondità (asse antero-posteriore) [cm o mm] - opzionale
 * @returns {number} massa in grammi
 */
function loboMassGold(L, W, D) {
  // Validazione input minimi
  if (!L || !W) return 0;
  
  // Conversione unità: toggle checked = cm, unchecked = mm
  const isCm = el.axisUnit ? el.axisUnit.checked : true;
  if (!isCm) {
    L = L / 10;
    W = W / 10;
    if (D) D = D / 10;
  }
  
  let massa;
  
  if (D && D > 0) {
    // ===== METODO 3 ASSI: Formula ellissoide completa =====
    const volume = ELLIPSOID_FACTOR * L * W * D;
    massa = volume * THYROID_DENSITY;
    
    console.log(
      `[loboMassGold] ELLISSOIDE 3D (Shabana 2006):\n` +
      `  V = 0.529 × ${L.toFixed(2)} × ${W.toFixed(2)} × ${D.toFixed(2)} = ${volume.toFixed(2)} mL\n` +
      `  m = ${volume.toFixed(2)} × 1.05 = ${massa.toFixed(2)} g`
    );
    
  } else {
    // ===== METODO 2 ASSI: Formula Dottorini (scintigrafia planare) =====
    massa = L * W * W * DOTTORINI_FACTOR;
    
    console.log(
      `[loboMassGold] DOTTORINI 2D (AIMN 2005):\n` +
      `  m = ${L.toFixed(2)} × ${W.toFixed(2)}² × 0.555 = ${massa.toFixed(2)} g`
    );
  }
  
  return massa;
}

/**
 * Calcola la massa di un lobo tiroideo con metodo VINTAGE (area misurata)
 * 
 * Formula empirica da Excel:
 *   m [g] = L × Area × 0.321 / 1000
 * 
 * Dove:
 *   L = asse longitudinale (craniocaudale)
 *   Area = area dell'ellisse misurata direttamente su immagine scintigrafica planare
 * 
 * @param {number} L - Lunghezza (asse cranio-caudale) [cm o mm]
 * @param {number} Area - Area misurata su scintigrafia [cm² o mm²]
 * @returns {number} massa in grammi
 */
function loboMassVintage(L, Area) {
  // Validazione input
  if (!L || !Area) return 0;
  
  // Conversione unità: toggle checked = cm, unchecked = mm
  const isCm = el.axisUnit ? el.axisUnit.checked : true;
  
  // ⚠️ VINTAGE_FACTOR è calibrato per mm/mm²
  // Converti sempre l'input a mm/mm² per il calcolo
  if (isCm) {
    L = L * 10;        // cm → mm
    Area = Area * 100; // cm² → mm²
  }
  // Se già in mm, non serve conversione
  
  // Formula vintage (sempre calcolata in mm/mm²)
  const massa = L * Area * VINTAGE_FACTOR;
  
  console.log(
    `[loboMassVintage] EMPIRICO VINTAGE (formula Excel):\n` +
    `  Input utente: ${isCm ? 'cm/cm²' : 'mm/mm²'}\n` +
    `  Calcolo in: L=${L.toFixed(2)} mm, Area=${Area.toFixed(2)} mm²\n` +
    `  m = ${L.toFixed(2)} × ${Area.toFixed(2)} × 0.000321 = ${massa.toFixed(4)} g`
  );
  
  return massa;
}

/**
 * Aggiorna il calcolo della massa con entrambi i metodi e visualizza i risultati
 */
function updateMass() {
  const isBasedow = el.patologia.value === "basedow";
  
  // ===== CALCOLO GOLD STANDARD =====
  let massGold = loboMassGold(
    num(el.L_R.value),
    num(el.W_R.value),
    num(el.D_R.value)
  );
  
  if (isBasedow) {
    const massGoldL = loboMassGold(
      num(el.L_L.value),
      num(el.W_L.value),
      num(el.D_L.value)
    );
    massGold += massGoldL;
  }
  
  // ===== CALCOLO VINTAGE =====
  let massVintage = loboMassVintage(
    num(el.L_R.value),
    num(el.Area_R.value)
  );
  
  if (isBasedow) {
    const massVintageL = loboMassVintage(
      num(el.L_L.value),
      num(el.Area_L.value)
    );
    massVintage += massVintageL;
  }
  
  // ===== DETERMINA METODO ATTIVO =====
  const isGoldActive = el.massMethod ? el.massMethod.checked : true;
  const massActive = isGoldActive ? massGold : massVintage;
  
  // ===== SALVA IN VARIABILI GLOBALI (per API) =====
  window.LAST_MASS_GOLD = massGold;
  window.LAST_MASS_VINTAGE = massVintage;
  window.LAST_MASS_ACTIVE = massActive;
  
  // ===== AGGIORNA INTERFACCIA =====
  // Massa attiva (usata per dosimetria)
  if (el.m0) {
    el.m0.textContent = massActive > 0 ? massActive.toFixed(1) : "—";
  }
  
  // Masse individuali per confronto
  if (el.m0_gold) {
    el.m0_gold.textContent = massGold > 0 ? massGold.toFixed(1) : "—";
  }
  if (el.m0_vintage) {
    el.m0_vintage.textContent = massVintage > 0 ? massVintage.toFixed(1) : "—";
  }
  
  console.log(
    `[updateMass] Metodo: ${isGoldActive ? 'Gold Standard' : 'Vintage'}\n` +
    `  Gold: ${massGold.toFixed(2)} g\n` +
    `  Vintage: ${massVintage.toFixed(2)} g\n` +
    `  Attiva: ${massActive.toFixed(2)} g`
  );
  
  return massActive;
}

function updateMeasureUI(){
  const isBasedow = el.patologia.value === "basedow";

  console.log(`[updateMeasureUI] Patologia = ${isBasedow ? "Basedow" : "Nodulo"}`);

  // ---- Assi tiroide ----
  // Lobo sinistro solo se Basedow
  if (el.leftLobe) {
    el.leftLobe.style.display = isBasedow ? "" : "none";
  }

  // Aggiorna massa tiroidea
  updateMass();

  // (opzionale) futuro hook per formule dosimetriche
  // updateDoseFormulaUI(isBasedow);
}
function updateMeasureUI(){
  const isBasedow = el.patologia.value === "basedow";

  console.log(`[updateMeasureUI] Patologia = ${isBasedow ? "Basedow" : "Nodulo"}`);

  // ---- Assi tiroide ----
  // Lobo sinistro solo se Basedow
  if (el.leftLobe) {
    el.leftLobe.style.display = isBasedow ? "" : "none";
  }

  // Aggiorna massa tiroidea
  updateMass();

  // (opzionale) futuro hook per formule dosimetriche
  // updateDoseFormulaUI(isBasedow);
}




// =======================
// TABELLA
// =======================
// =======================
// Aggiunge una riga misure
// =======================
function addRow(){

  const tbody = document.getElementById("measureTable");
  if (!tbody) return;

  const tr = document.createElement("tr");

  tr.innerHTML = `
    <!-- ROI -->
    <td>
      <input type="datetime-local" class="time-roi compact timepicker">
    </td>

    <td>
      <input type="number" class="thy compact">
    </td>

    <td>
      <input type="number" class="bg-thy compact">
    </td>

    <!-- STANDARD -->
    <td>
      <input type="datetime-local" class="time-std compact timepicker">
    </td>

    <td>
      <input type="number" class="std compact">
    </td>

    <td style="position: relative;">
      <input type="number" class="bg-std compact">
      <button class="btn-delete-inline" onclick="deleteRow(this)" title="Elimina">×</button>
    </td>
  `;

  tbody.appendChild(tr);
  const timeRoi = tr.querySelector(".time-roi");
  const timeStd = tr.querySelector(".time-std");
  syncDateToStd(timeRoi, timeStd);
}
// =======================
// Cancella una riga misure
// =======================
function deleteRow(button) {
  const tbody = document.getElementById("measureTable");
  
  // Mantieni almeno una riga
  if (tbody.rows.length <= 1) {
    alert('Devi avere almeno una riga di misura!');
    return;
  }
  
  // Conferma e cancella
  if (confirm('Eliminare questa misura?')) {
    const row = button.closest('tr');
    row.remove();
  }
}


// =======================
// NORMALIZZAZIONE
// =======================

function readMeasures() {

  const t = [];
  const u = [];
  const decay = [];

  // I-131
  const T12_h = 8.04 * 24;
  const lambda = Math.log(2) / T12_h;

  // Tempo di somministrazione (t0)
  const tAdminStr = el.t0?.value;
  if (!tAdminStr) {
    console.warn("[readMeasures] Tempo di somministrazione mancante");
    return { t, u, decay };
  }

  const tAdmin = new Date(tAdminStr);
  if (isNaN(tAdmin)) {
    console.warn("[readMeasures] Tempo di somministrazione non valido");
    return { t, u, decay };
  }

  // Scorri righe tabella
  el.table.querySelectorAll("tr").forEach(row => {

    const timeROIstr = row.querySelector(".time-roi")?.value;
    const timeSTDstr = row.querySelector(".time-std")?.value;
    if (!timeROIstr || !timeSTDstr) return;

    const tROI = new Date(timeROIstr);
    const tSTD = new Date(timeSTDstr);
    if (isNaN(tROI) || isNaN(tSTD)) return;

    // Tempo relativo alla somministrazione (ORE)
    const ti = (tROI - tAdmin) / 3600000;
    if (ti <= 0) return; // prima o coincidente con t0 → non valida

    // Conteggi netti
    const Cthy = num(row.querySelector(".thy")?.value);
    const Bthy = num(row.querySelector(".bg-thy")?.value) || 0;
    const Cstd = num(row.querySelector(".std")?.value);
    const Bstd = num(row.querySelector(".bg-std")?.value) || 0;

    if (![Cthy, Cstd].every(Number.isFinite)) return;

    const netThy = Cthy - Bthy;
    const netStd = Cstd - Bstd;
    if (netThy <= 0 || netStd <= 0) return;

    // Correzione decadimento STD → tempo ROI
    const deltaT_h = (tROI - tSTD) / 3600000;
    const stdCorr = netStd * Math.exp(-lambda * deltaT_h);
    if (stdCorr <= 0) return;

    // Uptake frazionale
    const ui = netThy / stdCorr;

    // Decadimento fisico da t0 a ti (per fit)
    const di = Math.exp(-lambda * ti);

    t.push(ti);
    u.push(ui);
    decay.push(di);

    console.log(
      `[readMeasures] t=${ti.toFixed(2)}h ` +
      `ROI=${netThy.toFixed(1)} ` +
      `STDcorr=${stdCorr.toFixed(1)} ` +
      `uptake=${ui.toExponential(3)}`
    );
  });

  console.log("[readMeasures] Punti validi:", t.length);
  return { t, u, decay };
}

/**
 * ============================================================================
 * SISTEMA DI TOAST PER RISULTATI FITTING
 * ============================================================================
 * 
 * Toast professionale per mostrare risultati dosimetrici e warning
 * 
 * METODO TEFF: Formula empirica clinica
 */

// ============================================================================
// CSS (inserire in <style> o file CSS separato)
// ============================================================================

const TOAST_CSS = `
<style id="toast-system-styles">
/* Container principale */
#toast-container {
  position: fixed;
  top: 20px;
  right: 20px;
  z-index: 10000;
  pointer-events: none;
  max-width: 420px;
}

/* Toast singolo */
.toast {
  pointer-events: auto;
  background: white;
  border-radius: 12px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.12), 0 2px 8px rgba(0, 0, 0, 0.08);
  margin-bottom: 16px;
  overflow: hidden;
  animation: toast-slide-in 0.4s cubic-bezier(0.16, 1, 0.3, 1);
  max-height: 600px;
  overflow-y: auto;
}

.toast.closing {
  animation: toast-slide-out 0.3s cubic-bezier(0.4, 0, 1, 1) forwards;
}

@keyframes toast-slide-in {
  from {
    transform: translateX(120%);
    opacity: 0;
  }
  to {
    transform: translateX(0);
    opacity: 1;
  }
}

@keyframes toast-slide-out {
  from {
    transform: translateX(0) scale(1);
    opacity: 1;
  }
  to {
    transform: translateX(120%) scale(0.95);
    opacity: 0;
  }
}

/* Header del toast */
.toast-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px;
  border-bottom: 1px solid #e5e7eb;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
}

.toast-header.warning {
  background: linear-gradient(135deg, #f59e0b 0%, #ef4444 100%);
}

.toast-header.success {
  background: linear-gradient(135deg, #10b981 0%, #059669 100%);
}

.toast-title {
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: 600;
  font-size: 15px;
}

.toast-icon {
  font-size: 20px;
}

.toast-close {
  background: rgba(255, 255, 255, 0.2);
  border: none;
  color: white;
  width: 28px;
  height: 28px;
  border-radius: 6px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  transition: all 0.2s;
  padding: 0;
  line-height: 1;
}

.toast-close:hover {
  background: rgba(255, 255, 255, 0.3);
  transform: scale(1.1);
}

/* Body del toast */
.toast-body {
  padding: 20px;
  color: #1f2937;
}

/* Sezione parametri */
.params-section {
  margin-bottom: 20px;
}

.params-section:last-child {
  margin-bottom: 0;
}

.params-title {
  font-size: 13px;
  font-weight: 600;
  color: #6b7280;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 12px;
  padding-bottom: 6px;
  border-bottom: 2px solid #e5e7eb;
}

/* Griglia parametri */
.params-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
}

.param-item {
  background: #f9fafb;
  border-radius: 8px;
  padding: 12px;
  border-left: 3px solid #667eea;
}

.param-label {
  font-size: 11px;
  color: #6b7280;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 4px;
}

.param-value {
  font-size: 18px;
  font-weight: 600;
  color: #111827;
  display: flex;
  align-items: baseline;
  gap: 4px;
}

.param-unit {
  font-size: 13px;
  font-weight: 400;
  color: #6b7280;
}

/* Warning section */
.warnings-section {
  background: #fef3c7;
  border: 2px solid #fbbf24;
  border-radius: 8px;
  padding: 14px 16px;
  margin-top: 16px;
}

.warning-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  color: #92400e;
  margin-bottom: 10px;
  font-size: 13px;
}

.warning-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 6px 0;
  font-size: 13px;
  color: #78350f;
}

.warning-item::before {
  content: "⚠";
  flex-shrink: 0;
  font-size: 14px;
}

/* Footer */
.toast-footer {
  padding: 12px 20px;
  background: #f9fafb;
  border-top: 1px solid #e5e7eb;
  font-size: 11px;
  color: #6b7280;
  text-align: center;
}

/* Scrollbar personalizzata */
.toast::-webkit-scrollbar {
  width: 6px;
}

.toast::-webkit-scrollbar-track {
  background: #f3f4f6;
}

.toast::-webkit-scrollbar-thumb {
  background: #d1d5db;
  border-radius: 3px;
}

.toast::-webkit-scrollbar-thumb:hover {
  background: #9ca3af;
}

/* Responsive */
@media (max-width: 640px) {
  #toast-container {
    right: 12px;
    left: 12px;
    max-width: none;
  }
  
  .params-grid {
    grid-template-columns: 1fr;
  }
}
</style>
`;

// ============================================================================
// INIZIALIZZAZIONE
// ============================================================================

let toastContainer = null;
let toastIdCounter = 0;

function initToastSystem() {
  // Inserisci CSS se non presente
  if (!document.getElementById('toast-system-styles')) {
    document.head.insertAdjacentHTML('beforeend', TOAST_CSS);
  }
  
  // Crea container se non esiste
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.id = 'toast-container';
    document.body.appendChild(toastContainer);
  }
}

// ============================================================================
// FUNZIONE PRINCIPALE: MOSTRA TOAST FITTING
// ============================================================================

/**
 * Mostra toast con risultati del fitting
 * 
 * @param {Object} params - Parametri del fitting
 * @param {number} params.Y - Parametro scala
 * @param {number} params.B - Costante eliminazione [h^-1]
 * @param {number} params.C - Costante captazione [h^-1]
 * @param {number} params.Umax - Uptake massimo [0-1]
 * @param {number} params.tUmax - Tempo uptake massimo [h]
 * @param {number} params.TIA - Time-integrated activity [h]
 * @param {number} params.Teff - Emivita efficace [h]
 * @param {Array<string>} [warnings] - Lista di warning
 */
function showFittingToast(params, warnings = []) {
  initToastSystem();
  
  const {
    Y, B, C,
    Umax, tUmax, TIA, Teff,
    ratio_CB
  } = params;
  
  // Crea ID univoco
  const toastId = `toast-${++toastIdCounter}`;
  
  // Determina tipo (success se no warning, warning altrimenti)
  const hasWarnings = warnings && warnings.length > 0;
  const toastType = hasWarnings ? 'warning' : 'success';
  
  // Costruisci HTML
  const toastHTML = `
    <div class="toast" id="${toastId}">
      <!-- Header -->
      <div class="toast-header ${toastType}">
        <div class="toast-title">
          <span class="toast-icon">${hasWarnings ? '⚠️' : '✓'}</span>
          <span>Risultati Fitting Cinetico</span>
        </div>
        <button class="toast-close" onclick="closeToast('${toastId}')" aria-label="Chiudi">
          ×
        </button>
      </div>
      
      <!-- Body -->
      <div class="toast-body">
        <!-- Parametri Modello -->
        <div class="params-section">
          <div class="params-title">Parametri Modello</div>
          <div class="params-grid">
            <div class="param-item">
              <div class="param-label">Y (scala)</div>
              <div class="param-value">
                <span>${Y.toFixed(4)}</span>
              </div>
            </div>
            <div class="param-item">
              <div class="param-label">B (eliminazione)</div>
              <div class="param-value">
                <span>${B.toFixed(6)}</span>
                <span class="param-unit">h⁻¹</span>
              </div>
            </div>
            <div class="param-item">
              <div class="param-label">C (captazione)</div>
              <div class="param-value">
                <span>${C.toFixed(4)}</span>
                <span class="param-unit">h⁻¹</span>
              </div>
            </div>
            <div class="param-item">
              <div class="param-label">Ratio C/B</div>
              <div class="param-value">
                <span>${ratio_CB ? ratio_CB.toFixed(2) : (C/B).toFixed(2)}</span>
              </div>
            </div>
          </div>
        </div>
        
        <!-- Grandezze Derivate -->
        <div class="params-section">
          <div class="params-title">Grandezze Dosimetriche</div>
          <div class="params-grid">
            <div class="param-item" style="border-left-color: #10b981;">
              <div class="param-label">T<sub>max</sub></div>
              <div class="param-value">
                <span>${tUmax.toFixed(2)}</span>
                <span class="param-unit">h</span>
              </div>
            </div>
            <div class="param-item" style="border-left-color: #10b981;">
              <div class="param-label">U<sub>max</sub></div>
              <div class="param-value">
                <span>${(Umax * 100).toFixed(2)}</span>
                <span class="param-unit">%</span>
              </div>
            </div>
            <div class="param-item" style="border-left-color: #3b82f6;">
              <div class="param-label">TIA frazionale [h]</div>
              <div class="param-value">
                <span>${TIA.toFixed(2)}</span>
                <span class="param-unit">h</span>
              </div>
            </div>
            <div class="param-item" style="border-left-color: #3b82f6;">
              <div class="param-label">T<sub>eff</sub></div>
              <div class="param-value">
                <span>${Teff.toFixed(1)}</span>
                <span class="param-unit">h (${(Teff/24).toFixed(2)} gg)</span>
              </div>
            </div>
          </div>
        </div>
        
        <!-- Warnings -->
        ${hasWarnings ? `
        <div class="warnings-section">
          <div class="warning-title">
            <span>⚠️</span>
            <span>Attenzione</span>
          </div>
          ${warnings.map(w => `<div class="warning-item">${w}</div>`).join('')}
        </div>
        ` : ''}
      </div>
      
      <!-- Footer -->
      <div class="toast-footer">
        Formula empirica clinica (u24, u72)
      </div>
    </div>
  `;
  
  // Inserisci nel container
  toastContainer.insertAdjacentHTML('afterbegin', toastHTML);
  
  // Auto-close dopo 10 secondi se success, 15 se warning
  const duration = hasWarnings ? 15000 : 10000;
  setTimeout(() => {
    closeToast(toastId);
  }, duration);
}

// Apre il toast con l'ultimo fitting calcolato (pulsante "Mostra fitting")
function mostraFitting() {
  if (!window.LAST_FIT) return alert("Esegui prima il fitting della curva");
  // Evita toast duplicati
  document.querySelectorAll('#toast-container .toast').forEach(t => t.remove());
  showFittingToast(window.LAST_FIT.result, window.LAST_FIT.warnings);
}
window.mostraFitting = mostraFitting;

// ============================================================================
// CHIUSURA TOAST
// ============================================================================

function closeToast(toastId) {
  const toast = document.getElementById(toastId);
  if (!toast) return;
  
  toast.classList.add('closing');
  
  setTimeout(() => {
    toast.remove();
  }, 300);
}

// Rendi accessibile globalmente
window.closeToast = closeToast;

// ============================================================================
// INTEGRAZIONE NELLA FUNZIONE derivatiFractional
// ============================================================================

/**
 * SOSTITUISCI LA TUA FUNZIONE derivatiFractional CON QUESTA:
 */
function derivatiFractional({ Y, B, C }) {
  
  // ========================================
  // VALIDAZIONE INPUT
  // ========================================
  
  if (!Y || !B || !C) {
    console.error('[derivatiFractional] Parametri mancanti:', { Y, B, C });
    return null;
  }
  
  if (Y <= 0 || B <= 0 || C <= 0) {
    console.error('[derivatiFractional] Parametri non validi (devono essere > 0):', { Y, B, C });
    return null;
  }
  
  if (!isFinite(Y) || !isFinite(B) || !isFinite(C)) {
    console.error('[derivatiFractional] Parametri non finiti:', { Y, B, C });
    return null;
  }
  
  // ========================================
  // CALCOLI BASE
  // ========================================
  
  const ratio_CB = C / B;
  const tUmax = Math.log(1 + ratio_CB) / C;
  const Umax = Y * ratio_CB * Math.pow(1 + ratio_CB, -(1 + B / C));
  const TIA = (Y * C) / (B * (B + C));
  
// ========================================
// CALCOLO Teff: FORMULA EMPIRICA CLINICA
// + Teff tipo Activity Tool (half-maximum)
// ========================================
//
// Formula empirica:
// Teff_emp = (5.277 + 0.295·u72 - 0.217·u24) × 24
//

// Uptake a 24h e 72h
const u24 = Y * Math.exp(-B * 24) * (1 - Math.exp(-C * 24));
const u72 = Y * Math.exp(-B * 72) * (1 - Math.exp(-C * 72));

const Teff_emp = (5.277 + 0.295 * u72 - 0.217 * u24) * 24; // [h]

// ------------------------------------------------
// Teff stile Activity Tool: half-maximum post-peak
// ------------------------------------------------

// tempo del massimo (analitico)
const tMax = Math.log(1 + C / B) / C;

// Umax coerente col modello
const Umax_fit =
  Y * Math.exp(-B * tMax) * (1 - Math.exp(-C * tMax));

// target = Umax / 2
const target = Umax_fit / 2;

// ricerca numerica dopo il massimo
let t = tMax;
const dt = 0.1; // h
while (t < tMax + 500) {
  const U =
    Y * Math.exp(-B * t) * (1 - Math.exp(-C * t));
  if (U <= target) break;
  t += dt;
}

const Teff_HM = t - tMax; // [h]

// ------------------------------------------------
// LOG DIAGNOSTICO COMPLETO
// ------------------------------------------------
console.log(
  `[Teff] Valori intermedi:\n` +
  `  u24        = ${(u24 * 100).toFixed(2)}%\n` +
  `  u72        = ${(u72 * 100).toFixed(2)}%\n` +
  `  Umax       = ${(Umax * 100).toFixed(2)}%\n` +
  `  tMax       = ${tMax.toFixed(2)} h\n` +
  `  Teff_emp   = ${Teff_emp.toFixed(2)} h (${(Teff_emp / 24).toFixed(2)} giorni)\n` +
  `  Teff_HM    = ${Teff_HM.toFixed(2)} h (${(Teff_HM / 24).toFixed(2)} giorni)`
);

// ------------------------------------------------
// SCELTA Teff DA USARE
// ------------------------------------------------
//const Teff = Teff_HM; // ← allineato con Activity Tool
const Teff = Teff_emp; // ← allineato con formula empirica come su MIM @ Mauriziano
  // ========================================
  // RACCOLTA WARNING
  // ========================================
  
  const warnings = [];
  
  // Check 1: Tmax
  if (tUmax < 1 || tUmax > 72) {
    warnings.push(`T<sub>max</sub> = ${tUmax.toFixed(2)}h fuori dal range tipico [1-72h]`);
  }
  
  // Check 2: Umax
  if (Umax < 0.15 || Umax > 0.90) {
    warnings.push(`U<sub>max</sub> = ${(Umax*100).toFixed(1)}% fuori dal range tipico [15-90%]`);
  }
  
  // Check 3: Teff
  if (Teff < 72 || Teff > 240) {
    warnings.push(`T<sub>eff</sub> = ${(Teff/24).toFixed(2)} giorni fuori dal range tipico [3-10 giorni]`);
  }
  
  // Check 4: C/B ratio
  if (ratio_CB < 10) {
    warnings.push(`C/B = ${ratio_CB.toFixed(2)} &lt; 10: uptake inaspettatamente lento`);
  }
  
  // Check 5: Validità formula empirica
  if (u24 < 0.05 || u72 < 0.05) {
    warnings.push(`Uptake basso (u24=${(u24*100).toFixed(1)}%, u72=${(u72*100).toFixed(1)}%): formula empirica meno accurata`);
  }
  
  // ========================================
  // LOG CONSOLE (mantieni per debug)
  // ========================================
  
  console.log(
    `┌─────────────────────────────────────────────────────────────┐\n` +
    `│ PARAMETRI DERIVATI (Formula Empirica)                      │\n` +
    `├─────────────────────────────────────────────────────────────┤\n` +
    `│ Y (scala)          = ${Y.toFixed(5)}                              │\n` +
    `│ B (eliminazione)   = ${B.toFixed(6)} h⁻¹                      │\n` +
    `│ C (captazione)     = ${C.toFixed(4)} h⁻¹                        │\n` +
    `├─────────────────────────────────────────────────────────────┤\n` +
    `│ Tmax (tempo max)   = ${tUmax.toFixed(2)} h                        │\n` +
    `│ Umax (uptake max)  = ${(Umax * 100).toFixed(2)} %                     │\n` +
    `│ TIA  (frazionale)   = ${TIA.toFixed(3)} h                          │\n` +
    `│ Teff (formula emp) = ${Teff.toFixed(1)} h   (= ${(Teff/24).toFixed(2)} giorni)  │\n` +
    `└─────────────────────────────────────────────────────────────┘`
  );
  
  if (warnings.length > 0) {
    warnings.forEach(w => console.warn('⚠️  ' + w.replace(/<[^>]*>/g, '')));
  }
  
  // ========================================
  // MOSTRA TOAST
  // ========================================
  
  const result = {
    Umax, tUmax, TIA, Teff,
    Y, B, C, ratio_CB,
    u24, u72  // aggiungi per tracciabilità
  };
  
  // Salva i risultati: il toast si apre solo su richiesta (pulsante "Mostra fitting")
  window.LAST_FIT = { result, warnings };
  const btnShowFit = document.getElementById('btnShowFit');
  if (btnShowFit) {
    btnShowFit.disabled = false;
    btnShowFit.textContent = warnings.length > 0 ? '⚠️ Mostra fitting' : 'Mostra fitting';
  }
  
  // ========================================
  // RETURN
  // ========================================
  
  return result;
}

// ============================================================================
// EXPORT (se usi moduli)
// ============================================================================

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    showFittingToast,
    closeToast,
    initToastSystem,
    derivatiFractional
  };
}





// =======================
// MODELLO MIM (come Python/MIM)
// f(t)=Y*exp(-B t)*(1-exp(-C t))
// =======================
const f = (t, Y, B, C) => Y * Math.exp(-B * t) * (1 - Math.exp(-C * t));

function sse(t, y, p){
  const {Y,B,C} = p;
  if(!(Y>0 && B>0 && C>0)) return Number.POSITIVE_INFINITY;
  let S = 0;
  for(let i=0;i<t.length;i++){
    const r = f(t[i],Y,B,C) - y[i];
    S += r*r;
  }
  return S;
}

// Jacobiano analitico (molto più stabile di differenze finite)
function jacobianRow(ti, Y, B, C){
  const eBt = Math.exp(-B*ti);
  const eCt = Math.exp(-C*ti);
  const g   = (1 - eCt);

  const dY = eBt * g;
  const dB = -ti * Y * eBt * g;
  const dC =  ti * Y * eBt * eCt; // d/dC (1-e^{-Ct}) = t*e^{-Ct}
  return [dY, dB, dC];
}

// risoluzione 3x3 (Gauss)
function solve3(A, b){
  // copia
  const M = [
    [A[0][0],A[0][1],A[0][2],b[0]],
    [A[1][0],A[1][1],A[1][2],b[1]],
    [A[2][0],A[2][1],A[2][2],b[2]],
  ];

  for(let col=0; col<3; col++){
    // pivot
    let piv = col;
    for(let r=col+1;r<3;r++){
      if(Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    }
    if(Math.abs(M[piv][col]) < 1e-15) return null;
    if(piv!==col){ const tmp=M[col]; M[col]=M[piv]; M[piv]=tmp; }

    // elimina
    const div = M[col][col];
    for(let c=col;c<4;c++) M[col][c] /= div;

    for(let r=0;r<3;r++){
      if(r===col) continue;
      const k = M[r][col];
      for(let c=col;c<4;c++) M[r][c] -= k*M[col][c];
    }
  }
  return [M[0][3], M[1][3], M[2][3]];
}

// stima iniziale di B dalla coda (se ho ≥2 punti tardivi)
function estimateB_fromTail(t, y, tmin=24){
  const pts = [];
  for(let i=0;i<t.length;i++){
    if(t[i] > tmin && y[i] > 0) pts.push([t[i], Math.log(y[i])]);
  }
  if(pts.length < 2) return null;

  const xm = pts.reduce((s,p)=>s+p[0],0)/pts.length;
  const ym = pts.reduce((s,p)=>s+p[1],0)/pts.length;

  let num=0, den=0;
  for(const [x,ly] of pts){
    num += (x-xm)*(ly-ym);
    den += (x-xm)*(x-xm);
  }
  if(den<=0) return null;
  const slope = num/den; // ly = a + slope*x
  const B = -slope;
  return (B>0 && isFinite(B)) ? B : null;
}

// Fit MIM-like: Gauss-Newton + damping + box constraints ("dogbox vibe")
function fitMIM(t, y, opts={}){
  const {
    forceZero = true,     // MIM Python include x=[0,...], y=[0,...]
    maxIter = 200,
    tol = 1e-12,
    // bounds “ragionevoli” per evitare soluzioni assurde
    Ymin = 1e-12, Ymax = 10,
    Bmin = 1e-6,  Bmax = 1,
    Cmin = 1e-6,  Cmax = 5,
  } = opts;

  // --- copia + sort per sicurezza
  let tt = t.slice();
  let yy = y.slice();

  // rimuovo eventuali (0,0) già presenti / duplicati
  const pairs = tt.map((ti,i)=>({t:ti,y:yy[i]}))
                  .filter(p => isFinite(p.t) && isFinite(p.y))
                  .sort((a,b)=>a.t-b.t);

  tt = pairs.map(p=>p.t);
  yy = pairs.map(p=>p.y);

  if(forceZero){
    // inserisco (0,0) solo se non già presente
    if(tt.length===0 || Math.abs(tt[0])>1e-9){
      tt = [0, ...tt];
      yy = [0, ...yy];
    } else if(Math.abs(yy[0])>1e-9){
      // se t=0 ma y non è 0 (dato sporco), lo porto a 0 stile MIM
      yy[0] = 0;
    }
  }

  console.log("[fitMIM] Inizio fit MIM-like, n punti =", tt.length);
  console.log("[fitMIM] Dati:", tt.map((ti,i)=>`(${ti}h, ${yy[i].toFixed(5)})`).join(", "));

  // ---------- multi-start (robustezza tipo tool clinico)
  const ymaxObs = Math.max(...yy.filter(v=>isFinite(v)));
  const Btail = estimateB_fromTail(tt, yy, 24);
  const starts = [];

  const B0s = [Btail ?? 0.005, 0.003, 0.008, 0.012].filter(v=>v>0);
  const C0s = [0.05, 0.10, 0.20, 0.40, 0.80];
  for(const B0 of B0s){
    for(const C0 of C0s){
      const Y0 = Math.min(Math.max(ymaxObs*1.2, 0.05), Ymax);
      starts.push({Y:Y0, B:B0, C:C0});
    }
  }

  let best = null;
  let bestS = Number.POSITIVE_INFINITY;

  for(const p0 of starts){
    let p = {...p0};

    // clamp iniziale
    p.Y = Math.min(Math.max(p.Y, Ymin), Ymax);
    p.B = Math.min(Math.max(p.B, Bmin), Bmax);
    p.C = Math.min(Math.max(p.C, Cmin), Cmax);

    let lambda = 1e-2; // damping
    let prevS = sse(tt, yy, p);

    for(let it=0; it<maxIter; it++){
      const Y=p.Y, B=p.B, C=p.C;

      // costruisco J^T J e J^T r
      let JTJ = [[0,0,0],[0,0,0],[0,0,0]];
      let JTr = [0,0,0];

      for(let i=0;i<tt.length;i++){
        const ti = tt[i];
        const fi = f(ti,Y,B,C);
        const ri = fi - yy[i];

        const [dY,dB,dC] = jacobianRow(ti,Y,B,C);

        // JTJ += J^T J
        JTJ[0][0] += dY*dY;  JTJ[0][1] += dY*dB;  JTJ[0][2] += dY*dC;
        JTJ[1][0] += dB*dY;  JTJ[1][1] += dB*dB;  JTJ[1][2] += dB*dC;
        JTJ[2][0] += dC*dY;  JTJ[2][1] += dC*dB;  JTJ[2][2] += dC*dC;

        // JTr += J^T r
        JTr[0] += dY*ri;
        JTr[1] += dB*ri;
        JTr[2] += dC*ri;
      }

      // damping (LM): (JTJ + lambda*I) delta = -JTr
      const A = [
        [JTJ[0][0] + lambda, JTJ[0][1],          JTJ[0][2]],
        [JTJ[1][0],          JTJ[1][1] + lambda, JTJ[1][2]],
        [JTJ[2][0],          JTJ[2][1],          JTJ[2][2] + lambda],
      ];
      const b = [-JTr[0], -JTr[1], -JTr[2]];

      const delta = solve3(A,b);
      if(!delta) break;

      // trial step + box projection (dogbox vibe)
      const trial = {
        Y: Math.min(Math.max(Y + delta[0], Ymin), Ymax),
        B: Math.min(Math.max(B + delta[1], Bmin), Bmax),
        C: Math.min(Math.max(C + delta[2], Cmin), Cmax),
      };

      const S = sse(tt, yy, trial);

      if(S < prevS){
        // accetto e riduco lambda
        p = trial;
        if(Math.abs(prevS - S) < tol) break;
        prevS = S;
        lambda *= 0.3;
        if(lambda < 1e-12) lambda = 1e-12;
      } else {
        // rifiuto e aumento lambda (passo più conservativo)
        lambda *= 3.0;
        if(lambda > 1e6) break;
      }
    }

    const Sf = sse(tt, yy, p);
    if(Sf < bestS){
      bestS = Sf;
      best = p;
    }
  }

  console.log(
    `[fitMIM] Fit completato: Y=${best.Y.toFixed(3)}, ` +
    `B=${best.B.toExponential(3)}, C=${best.C.toFixed(3)} (SSE=${bestS.toExponential(3)})`
  );
  return best;
}








// =======================
// PIPELINE
// =======================
function runFit(){
  const A = num(el.Aadmin.value);
  if (!A) return alert("Inserisci attività somministrata");

  const { t, u, decay } = readMeasures();
  // punto fisico di somministrazione
t.unshift(0);
u.unshift(0);
decay.unshift(1);
  if (t.length < 3) return alert("Servono almeno 3 punti");

  // Apz(t)/Apz(0) frazionale (MIM Python: y=[0,Apz1,Apz2,...])
  const apz = t.map((_, i) => u[i] * decay[i]);

  console.log("[runFit] Dati (frazionali) per fit:");
  t.forEach((ti,i)=>console.log(`   (${ti}h, ${apz[i].toFixed(5)})`));

  // MIM-like: includo (0,0) come nel Python
  const p = fitMIM(t, apz, { forceZero: true });

  const d = derivatiFractional(p);

  el.Umax.textContent = d.Umax.toFixed(3);
  el.Teff.textContent = d.Teff.toFixed(1);
  el.TIA.textContent  = d.TIA.toFixed(2);
  if (el.Tmax) el.Tmax.textContent = d.tUmax.toFixed(2);

  // Per il plot voglio vedere anche il punto (0,0) come MIM
  const tPlot = [0, ...t];
  const yPlot = [0, ...apz];
  plot(tPlot, yPlot, p);

  STATE = { p, d, t: tPlot, apz: yPlot, A };

  console.log("[runFit] Fit completato (MIM-like)", STATE);
 // updatePatologiaStimata();
}






// =======================
// GRAFICO
// =======================
function plot(t, y, p) {
  console.log("[plot] Genero grafico SVG");
  
  const container = el.canvas;
  if (!container) return;
  
  // Genera curva fitted
  const tMax = Math.max(...t, 100);
  const xs = [...Array(100).keys()].map(i => tMax * i / 99);
  const ys = xs.map(x => f(x, p.Y, p.B, p.C));
  
  // Dimensioni grafico
  const width = 800;
  const height = 400;
  const margin = { top: 20, right: 20, bottom: 50, left: 60 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  
  // Scale
  const xMin = 0;
  const xMax = tMax * 1.05;
  const yMin = 0;
  const yMax = Math.max(...y, ...ys) * 1.1;
  
  const scaleX = (ti) => margin.left + (ti - xMin) / (xMax - xMin) * plotWidth;
  const scaleY = (u) => height - margin.bottom - (u - yMin) / (yMax - yMin) * plotHeight;
  
  // Crea SVG
  let svg = `
    <svg width="100%" height="${height}" viewBox="0 0 ${width} ${height}" style="background:#0c1725;border-radius:10px;">
      <!-- Griglia -->
      <g stroke="#2b3b52" stroke-width="1" opacity="0.5">`;
  
  // Griglia verticale
  for (let ti = 0; ti <= xMax; ti += Math.ceil(xMax / 10)) {
    const x = scaleX(ti);
    svg += `<line x1="${x}" y1="${margin.top}" x2="${x}" y2="${height - margin.bottom}"/>`;
  }
  
  // Griglia orizzontale
  for (let i = 0; i <= 5; i++) {
    const u = yMin + (yMax - yMin) * i / 5;
    const yPos = scaleY(u);
    svg += `<line x1="${margin.left}" y1="${yPos}" x2="${width - margin.right}" y2="${yPos}"/>`;
  }
  
  svg += `</g>`;
  
  // Assi
  svg += `
      <line x1="${margin.left}" y1="${margin.top}" x2="${margin.left}" y2="${height - margin.bottom}" stroke="#9bb0c9" stroke-width="2"/>
      <line x1="${margin.left}" y1="${height - margin.bottom}" x2="${width - margin.right}" y2="${height - margin.bottom}" stroke="#9bb0c9" stroke-width="2"/>`;
  
  // Etichette asse X
  for (let ti = 0; ti <= xMax; ti += Math.ceil(xMax / 10)) {
    const x = scaleX(ti);
    svg += `<text x="${x}" y="${height - margin.bottom + 20}" fill="#9bb0c9" text-anchor="middle" font-size="12">${ti.toFixed(0)}</text>`;
  }
  svg += `<text x="${width / 2}" y="${height - 5}" fill="#e8f0fb" text-anchor="middle" font-size="14" font-weight="600">Tempo (h)</text>`;
  
  // Etichette asse Y
  for (let i = 0; i <= 5; i++) {
    const u = yMin + (yMax - yMin) * i / 5;
    const yPos = scaleY(u);
    svg += `<text x="${margin.left - 10}" y="${yPos + 4}" fill="#9bb0c9" text-anchor="end" font-size="12">${u.toFixed(3)}</text>`;
  }
  svg += `<text x="15" y="${height / 2}" fill="#e8f0fb" text-anchor="middle" font-size="14" font-weight="600" transform="rotate(-90, 15, ${height / 2})">Uptake frazionale</text>`;
  
  // Curva fitted
  let pathD = '';
  for (let i = 0; i < xs.length; i++) {
    const x = scaleX(xs[i]);
    const yPos = scaleY(ys[i]);
    pathD += (i === 0 ? 'M' : 'L') + `${x},${yPos} `;
  }
  svg += `<path d="${pathD}" fill="none" stroke="#7dd3fc" stroke-width="2"/>`;
  
  // Punti sperimentali
  for (let i = 0; i < t.length; i++) {
    const x = scaleX(t[i]);
    const yPos = scaleY(y[i]);
   // svg += `<circle cx="${x}" cy="${yPos}" r="5" fill="#58a6ff" stroke="#e8f0fb" stroke-width="1"/>`;
  
  svg += `<circle cx="${x}" cy="${yPos}" r="5"
        fill="#ff4d4d"
        stroke="#ffd6d6"
        stroke-width="1.2"/>`;
  }
  // Legenda
  svg += `
      <g transform="translate(${width - 200}, ${margin.top + 10})">
        <rect x="0" y="0" width="180" height="50" fill="#0f1b2a" stroke="#2b3b52" rx="5"/>
        <circle cx="15" cy="15" r="5" fill="#ff4d4d"/>
        <text x="25" y="19" fill="#e8f0fb" font-size="12">Dati sperimentali</text>
        <line x1="10" y1="35" x2="20" y2="35" stroke="#7dd3fc" stroke-width="2"/>
        <text x="25" y="39" fill="#e8f0fb" font-size="12">Curva fitted (MIM)</text>
      </g>
    </svg>`;
  
  container.innerHTML = svg;
}



// =======================
// TERAPIA
// =======================
function calcTherapy(){
  if(!STATE) return alert("Esegui prima il fit");
  const m=updateMass();
  const Dt=num(el.Dt.value);
  if(!m || !Dt) return alert("Massa o Dose target mancanti");
  const pat=el.patologia.value;
  const {Umax,Teff,TIA}=STATE.d;

  let A0=NaN;
  if (pat==="basedow"){
    A0=(m*Dt)/(Umax*Teff)*(5.656 - 5.08e-5*(m*Dt/Umax));
    console.log(`[calcTherapy][Basedow] m=${m.toFixed(1)}g, Dt=${Dt}, Umax=${Umax.toExponential(3)}, Teff=${Teff.toFixed(1)}h => A0=${A0.toFixed(1)} MBq`);
  }
if (pat === "nodulo") {

  // Teff dal fit è in ORE → converto in GIORNI
  const Teff_d = Teff / 24;

  // Formula Marinelli/MIRD per nodulo
  A0 = 5.7 * m * Dt / (Umax * Teff);

  console.log(
    `[calcTherapy][Nodulo] m=${m.toFixed(1)} g, ` +
    `Dt=${Dt} Gy, Umax=${Umax.toExponential(3)}, ` +
    `Teff=${Teff.toFixed(1)} h → A0=${A0.toFixed(1)} MBq`
  );
}

  if(el.fSym && el.fNum){
    if(pat==="basedow"){
      el.fSym.textContent="Basedow: A₀ = (m·Dt)/(Umax·Teff)·(5.656 − 5.08·10⁻⁵·m·Dt/Umax)";
      el.fNum.textContent=`= (${m.toFixed(1)}·${Dt})/(${Umax.toFixed(3)}·${Teff.toFixed(1)}) · ...`;
    }
if(pat === "nodulo"){
  el.fSym.textContent = "Nodulo: A₀ = 5.7 · m · Dt / (Umax · Teff)";
  el.fNum.textContent =
    `= 5.7 · ${m.toFixed(1)} · ${Dt} / ` +
    `(${Umax.toExponential(2)} · ${(Teff/24).toFixed(2)})`;
}

  }

  if(isFinite(A0)){
    const val=Math.round(A0);
    el.Asugg.textContent=val;
    el.Asugg.classList.remove("asugg-ok","asugg-high");
    if(val>=600) el.Asugg.classList.add("asugg-high");
    else el.Asugg.classList.add("asugg-ok");
    
    // Salva in variabile globale (per API)
    window.LAST_A_SUGG = val;
    
    console.log("[calcTherapy] Attività suggerita =", val, "MBq");
  }else{
    el.Asugg.textContent="—";
    el.Asugg.classList.remove("asugg-ok","asugg-high");
    window.LAST_A_SUGG = null;
    console.warn("[calcTherapy] Calcolo attività non riuscito");
  }
}



//==============================================================
//   specchietto per Dose in Gy da attività somministrata
//==============================================================

function calcolaDose(){

  if (!STATE || !STATE.d){
    alert("Eseguire prima il fitting");
    return;
  }

  const A0 = num(document.getElementById("A_given").value);
  if (!A0 || A0 <= 0){
    alert("Inserire una attività valida");
    return;
  }

  const { Umax, Teff } = STATE.d;
  const m = updateMass();
  const pat = el.patologia.value;

  if (!m){
    alert("Massa non valida");
    return;
  }

  let D;

  if (pat === "nodulo"){
    // Formula inversa Marinelli
    D = A0 * Umax * Teff / (5.7 * m);
  } else {
    // Basedow: inversione della formula quadratica completa
    // A0 = (m·Dt)/(Umax·Teff) · [5.656 - 5.08e-5 · (m·Dt/Umax)]
    // Riscriviamo come: a·Dt² + b·Dt + c = 0
    
    const a = -5.08e-5 * m * m / (Umax * Umax * Teff);
    const b = 5.656 * m / (Umax * Teff);
    const c = -A0;
    
    // Formula risolutiva: Dt = (-b + sqrt(b² - 4ac)) / (2a)
    // Usiamo il segno + perché cerchiamo la soluzione positiva
    const discriminant = b * b - 4 * a * c;
    
    if (discriminant < 0) {
      console.error("[calcolaDose] Discriminante negativo: soluzione non fisica");
      D = NaN;
    } else {
      D = (-b + Math.sqrt(discriminant)) / (2 * a);
    }
  }

  document.getElementById("Dose_calc").textContent = D.toFixed(1);
  window.LAST_DOSE_GY = D;

  console.log(
    `[calcolaDose] pat=${pat}, A0=${A0}, m=${m.toFixed(1)}, ` +
    `Umax=${Umax.toFixed(2)}, Teff=${Teff.toFixed(1)} → D=${D.toFixed(1)} Gy`
  );
}

// =======================


function hoursFromT0(datetimeStr){
  if(!datetimeStr || !el.t0.value) return null;

  const t0 = new Date(el.t0.value);
  const ti = new Date(datetimeStr);

  const dt = (ti - t0) / 3600000; // ms → ore

  return dt >= 0 ? dt : null;
}

function updateAreaUnitLabels() {
  const unitaMisura = document.getElementById('axisUnit').checked ? 'cm' : 'mm';
  const labels = document.querySelectorAll('.area-unit-label');
  labels.forEach(label => {
    label.textContent = unitaMisura + '²';
  });
}

// =======================
function init() {
  toggleLobes();
  
  // Event listener per cambio unità di misura assi
  document.getElementById('axisUnit').addEventListener('change', function() {
    updateAreaPlaceholder();
    updateAreaUnitLabels();
    // Rivalidare le aree se già inserite
    if (document.getElementById('Area_R').value) validateArea('R');
    if (document.getElementById('Area_L').value) validateArea('L');
  });
  
  // Inizializza le etichette unità
  updateAreaUnitLabels();
}

document.addEventListener("DOMContentLoaded", init);




//=============================================================
//    Genera grafico SVG per il report (versione stampabile)
//=============================================================
function generateReportChart() {
  if (!STATE || !STATE.t || !STATE.apz) {
    return '<div style="text-align:center;color:#999;padding:40px;">Nessun grafico disponibile</div>';
  }

  const { t, apz, p } = STATE;
  
  // Genera curva fitted
  const tMax = Math.max(...t, 100);
  const xs = [...Array(100).keys()].map(i => tMax * i / 99);
  const ys = xs.map(x => f(x, p.Y, p.B, p.C));
  
  // Dimensioni grafico per stampa
  const width = 700;
  const height = 350;
  const margin = { top: 20, right: 20, bottom: 50, left: 70 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  
  // Scale
  const xMin = 0;
  const xMax = tMax * 1.05;
  const yMin = 0;
  const yMax = Math.max(...apz, ...ys) * 1.1;
  
  const scaleX = (ti) => margin.left + (ti - xMin) / (xMax - xMin) * plotWidth;
  const scaleY = (u) => height - margin.bottom - (u - yMin) / (yMax - yMin) * plotHeight;
  
  // Crea SVG
  let svg = `
    <svg width="100%" height="${height}" viewBox="0 0 ${width} ${height}" style="background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;">
      <!-- Griglia -->
      <g stroke="#e5e7eb" stroke-width="1" opacity="0.7">`;
  
  // Griglia verticale
  for (let ti = 0; ti <= xMax; ti += Math.ceil(xMax / 10)) {
    const x = scaleX(ti);
    svg += `<line x1="${x}" y1="${margin.top}" x2="${x}" y2="${height - margin.bottom}"/>`;
  }
  
  // Griglia orizzontale
  for (let i = 0; i <= 5; i++) {
    const u = yMin + (yMax - yMin) * i / 5;
    const yPos = scaleY(u);
    svg += `<line x1="${margin.left}" y1="${yPos}" x2="${width - margin.right}" y2="${yPos}"/>`;
  }
  
  svg += `</g>`;
  
  // Assi
  svg += `
      <line x1="${margin.left}" y1="${margin.top}" x2="${margin.left}" y2="${height - margin.bottom}" stroke="#374151" stroke-width="2"/>
      <line x1="${margin.left}" y1="${height - margin.bottom}" x2="${width - margin.right}" y2="${height - margin.bottom}" stroke="#374151" stroke-width="2"/>`;
  
  // Etichette asse X
  for (let ti = 0; ti <= xMax; ti += Math.ceil(xMax / 10)) {
    const x = scaleX(ti);
    svg += `<text x="${x}" y="${height - margin.bottom + 20}" fill="#374151" text-anchor="middle" font-size="11">${ti.toFixed(0)}</text>`;
  }
  svg += `<text x="${width / 2}" y="${height - 5}" fill="#111827" text-anchor="middle" font-size="13" font-weight="600">Tempo (ore)</text>`;
  
  // Etichette asse Y
  for (let i = 0; i <= 5; i++) {
    const u = yMin + (yMax - yMin) * i / 5;
    const yPos = scaleY(u);
    svg += `<text x="${margin.left - 10}" y="${yPos + 4}" fill="#374151" text-anchor="end" font-size="11">${u.toFixed(3)}</text>`;
  }
  svg += `<text x="20" y="${height / 2}" fill="#111827" text-anchor="middle" font-size="13" font-weight="600" transform="rotate(-90, 20, ${height / 2})">Uptake frazionale normalizzato</text>`;
  
  // Curva fitted
  let pathD = '';
  for (let i = 0; i < xs.length; i++) {
    const x = scaleX(xs[i]);
    const yPos = scaleY(ys[i]);
    pathD += (i === 0 ? 'M' : 'L') + `${x},${yPos} `;
  }
  svg += `<path d="${pathD}" fill="none" stroke="#2563eb" stroke-width="2.5"/>`;
  
// Nella funzione generateReportChart(), dopo aver disegnato i punti (circa riga 80-90):

// Punti sperimentali CON ETICHETTE (X, Y)
for (let i = 0; i < t.length; i++) {
  const x = scaleX(t[i]);
  const yPos = scaleY(apz[i]);
  
  // Cerchio
  svg += `<circle cx="${x}" cy="${yPos}" r="5" fill="#ef4444" stroke="#7f1d1d" stroke-width="1.5"/>`;
  
  // Etichetta con coordinate (X, Y)
  svg += `<text x="${x}" y="${yPos - 10}" fill="#374151" text-anchor="middle" font-size="9" font-weight="600">
    (${t[i].toFixed(1)}, ${apz[i].toFixed(3)})
  </text>`;
}
  
  // Legenda
  svg += `
      <g transform="translate(${width - 180}, ${margin.top + 10})">
        <rect x="0" y="0" width="170" height="50" fill="#f8fafc" stroke="#cbd5e1" rx="4"/>
        <circle cx="15" cy="15" r="5" fill="#ef4444" stroke="#7f1d1d" stroke-width="1.5"/>
        <text x="28" y="19" fill="#111827" font-size="11">Dati sperimentali</text>
        <line x1="10" y1="35" x2="20" y2="35" stroke="#2563eb" stroke-width="2.5"/>
        <text x="28" y="39" fill="#111827" font-size="11">Fit curva </text>
      </g>
    </svg>`;
  
  return svg;
}



//=============================================================
//    Genera report HTML completo - VERSIONE CORRETTA
//=============================================================
function buildReportHTML() {
  if (!STATE || !STATE.d) {
    alert("Eseguire prima il fitting");
    return null;
  }

  const d = STATE.d;
  const today = new Date().toLocaleDateString("it-IT");

  // =========================
  // FUNZIONE UTIL
  // =========================
function formatDateIT(dateStr) {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d)) return dateStr; // fallback di sicurezza
  return d.toLocaleDateString("it-IT");
}


  // =========================
  // DATI PAZIENTE
  // =========================
  const patient = {
    id: el.patID.value || "—",
    nome: el.nome.value || "—",
    cognome: el.cognome.value || "—",
    dob: formatDateIT(el.dob.value),
    patologia: el.patologia.value ? el.patologia.value.toUpperCase() : "—"
  };

  // =========================
  // ATTIVITÀ SOMMINISTRATA
  // =========================
  const A_admin_probe = num(el.Aadmin.value) || 0;
  const lambda = Math.log(2) / (8.04 * 24); // I-131 lambda in h^-1
  
  
  // =========================
// DATA/ORA SOMMINISTRAZIONE PROBE
// =========================
const t0_raw = $("t0")?.value || "";
let t0_fmt = "—";

if (t0_raw) {
  const d0 = new Date(t0_raw);
  t0_fmt =
    d0.toLocaleDateString("it-IT") + " " +
    d0.toLocaleTimeString("it-IT", {
      hour: "2-digit",
      minute: "2-digit"
    });
}

  

// =========================
// MISURE CON CONTEGGI REALI E UPTAKE GREZZO
// =========================


let rows = "";
let pointsData = []; // Per raccogliere i punti da plottare

const t0 = new Date(el.t0.value);
if (isNaN(t0)) {
  rows = `<tr><td colspan="5">Tempo somministrazione non valido</td></tr>`;
} else {
  el.table.querySelectorAll("tr").forEach(row => {
    const timeROI = row.querySelector(".time-roi")?.value;
    const timeSTD = row.querySelector(".time-std")?.value;
    
    if (!timeROI || !timeSTD) return;
    
    const tROI = new Date(timeROI);
    const tSTD = new Date(timeSTD);
    
    if (isNaN(tROI) || isNaN(tSTD)) return;
    
    // Tempo in ore
    const t_h = (tROI - t0) / 3600000;
    if (t_h <= 0) return;
    
    // Conteggi
    const Cthy = num(row.querySelector(".thy")?.value);
    const Bthy = num(row.querySelector(".bg-thy")?.value) || 0;
    const Cstd = num(row.querySelector(".std")?.value);
    const Bstd = num(row.querySelector(".bg-std")?.value) || 0;
    
    if (![Cthy, Cstd].every(Number.isFinite)) return;
    
    const netThy = Cthy - Bthy;
    const netStd = Cstd - Bstd;
    
    if (netThy <= 0 || netStd <= 0) return;
    
    // Correzione decadimento STD → ROI
    const deltaT_h = (tROI - tSTD) / 3600000;
    const stdCorr = netStd * Math.exp(-lambda * deltaT_h);
    
    if (stdCorr <= 0) return;
    
    // ✅ UPTAKE FRAZIONALE (NON corretto per decadimento)
    const uptake = netThy / stdCorr;
    
    // ✅ ATTIVITÀ PAZIENTE (SI corretto per decadimento)
    const A_paziente = uptake * A_admin_probe * Math.exp(-lambda * t_h);
    
    // Salva il punto per il grafico
    pointsData.push({ x: t_h, y: uptake });
    
    rows += `
      <tr>
        <td>${t_h.toFixed(2)}</td>
        <td>${netThy.toFixed(1)}</td>
        <td>${stdCorr.toFixed(1)}</td>
        <td>${(uptake*100).toFixed(1)}</td>
        <td>${A_paziente.toFixed(2)}</td>
      </tr>
    `;
  });
}

if (!rows) {
  rows = `<tr><td colspan="5">Nessuna misura valida</td></tr>`;
}


  // =========================
  // PARAMETRI DOSIMETRICI
  // =========================
  const m = updateMass();
  const A_sugg = num(el.Asugg.textContent) || 0;
  const Dt = num(el.Dt.value) || 0;
  const A_somm = num($("A_given")?.value) || 0;
  const DoseCalc = num($("Dose_calc")?.textContent) || 0;

  // Colori condizionali (verde ≤ 600, rosso > 600)
  const colorFor = (A) => (A > 0 && A <= 600) ? "#16a34a" : "#dc2626";

  // =========================
  // GENERA GRAFICO SVG
  // =========================
  const chartSVG = generateReportChart();

  // =========================
  // HTML COMPLETO
  // =========================
  const html = `
<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="UTF-8">
<title>Report tecnico – Dosimetria tiroidea I-131</title>
<style>
  @page {
    size: A4 portrait;
    margin: 15mm 20mm;
  }

  * { box-sizing: border-box; }

  body {
    font-family: "Segoe UI", Roboto, Arial, sans-serif;
    margin: 0;
    padding: 0;
    color: #111;
    line-height: 1.5;
    font-size: 13px;
  }

  .page {
    padding: 20px 32px;
    max-width: 210mm;
    margin: 0 auto;
  }

  /* INTESTAZIONE */
  .header {
    border-bottom: 3px solid #2563eb;
    padding: 20px 0 15px;
    margin-bottom: 20px;
    display: grid;
    grid-template-columns: 120px 1fr 120px;
    gap: 20px;
    align-items: center;
  }

  .header-logo-left, .header-logo-right {
    min-height: 80px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 11px;
    color: #999;
    text-align: center;
    border-radius: 4px;
  }

  .header-center {
    text-align: center;
  }

  .header-center h1 {
    font-size: 20px;
    margin: 0 0 4px 0;
    color: #1d4ed8;
    font-weight: 700;
  }

  .header-center .subtitle {
    font-size: 12px;
    color: #444;
    margin: 2px 0;
  }

  /* SEZIONI */
  h2 {
    font-size: 16px;
    margin-top: 20px;
    margin-bottom: 10px;
    border-bottom: 2px solid #2563eb;
    padding-bottom: 4px;
    color: #1d4ed8;
    font-weight: 700;
  }

  h3 {
    font-size: 14px;
    margin-top: 16px;
    margin-bottom: 8px;
    color: #333;
  }

  /* TABELLE */
  table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 10px;
    font-size: 12px;
  }

  th, td {
    border: 1px solid #999;
    padding: 6px 8px;
    text-align: center;
  }

  th {
    background: #e0f2fe;
    color: #0369a1;
    font-weight: 600;
  }

  td {
    background: #f8fafc;
  }

  /* GRID CARDS */
  .grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 12px;
    margin-top: 12px;
  }

  .card {
    border: 2px solid #2563eb;
    padding: 12px;
    text-align: center;
    background: linear-gradient(180deg, #f8fafc, #e0f2fe);
    border-radius: 6px;
  }

  .card-title {
    font-size: 11px;
    color: #444;
    margin-bottom: 6px;
  }

  .card-value {
    font-size: 20px;
    font-weight: bold;
  }

  .unit {
    font-size: 12px;
    font-weight: normal;
    color: #666;
  }

  /* GRAFICO */
  .chart-container {
    margin: 16px 0;
    padding: 12px;
    background: #f8fafc;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    page-break-inside: avoid;
  }

  .chart-container h3 {
    margin-top: 0;
    margin-bottom: 8px;
    font-size: 13px;
    color: #1d4ed8;
  }

  /* FIRME */
  .signatures {
    margin-top: 40px;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 30px;
    page-break-inside: avoid;
  }

  .sign {
    text-align: center;
    font-size: 12px;
  }

  .sign-label {
    display: inline-block;
    min-width: 120px;
    padding: 2px 4px;
    border-radius: 3px;
    outline: none;
    cursor: text;
  }

  .sign-label:hover,
  .sign-label:focus {
    background: #f0f4ff;
    box-shadow: 0 0 0 1px #6366f1;
  }

  @media print {
    .sign-label {
      background: none !important;
      box-shadow: none !important;
    }
  }

  .sign-field {
    display: block;
    margin-top: 8px;
    border-bottom: 2px solid #374151;
    padding: 2px 4px;
    min-height: 22px;
    outline: none;
    font-size: 12px;
    color: #111;
    text-align: center;
  }

  .sign-field:empty::before {
    content: attr(data-placeholder);
    color: #9ca3af;
    pointer-events: none;
  }

  .sign-field:hover,
  .sign-field:focus {
    background: #f0f4ff;
    box-shadow: 0 0 0 1px #6366f1;
    border-radius: 3px 3px 0 0;
  }

  @media print {
    .sign-field {
      border-bottom: 1px solid #000;
      background: none !important;
      box-shadow: none !important;
    }
    .sign-field:empty::before {
      content: none;
    }
  }

  /* UTILITY */
  .small {
    font-size: 11px;
    color: #555;
    margin: 8px 0;
  }

  .meta {
    text-align: center;
    font-size: 11px;
    color: #666;
    margin-bottom: 16px;
  }

  /* STAMPA */
  @media print {
    body { margin: 0; padding: 0; }
    .page { padding: 0; max-width: 100%; }
   .header-logo-left, .header-logo-right {
  min-height: 80px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none !important;
}

    h2 { page-break-after: avoid; }
    table, .grid, .chart-container, .signatures { page-break-inside: avoid; }
    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .toolbar { display: none !important; }
  }

  /* TOOLBAR */
  .toolbar {
    position: fixed;
    top: 10px;
    left: 10px;
    z-index: 9999;
    display: flex;
    gap: 8px;
  }

  .toolbar button {
    padding: 8px 16px;
    border: none;
    border-radius: 6px;
    cursor: pointer;
    font-weight: 600;
    font-size: 13px;
  }

  .btn-print {
    background: #2563eb;
    color: white;
  }

  .btn-save {
    background: #059669;
    color: white;
  }

  .btn-back {
    background: #4b5563;
    color: white;
  }
  .logo-toggle {
  display: flex;
  gap: 12px;
  align-items: center;
  background: #f1f5f9;
  padding: 6px 10px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  color: #1e293b;
}

.logo-toggle label {
  cursor: pointer;
}

.logo-toggle input {
  margin-right: 4px;
}

</style>
</head>

<body>

<div class="toolbar">
  <div class="logo-toggle">
    <label>
      <input type="radio" name="hospital" value="mauriziano" >
      Mauriziano
    </label>
    <label>
      <input type="radio" name="hospital" value="sanluigi" checked>
      San Luigi
    </label>
  </div>

<button class="btn-back" onclick="window.close()">← Indietro</button>
<button class="btn-print" onclick="printWithFilename()">🖨️ Stampa</button>
<button class="btn-save" onclick="printWithFilename()">💾 Salva PDF</button>

</div>


<div class="page">

  <!-- INTESTAZIONE -->
  <div class="header">
    <div class="header-logo-left" id="logo-left"></div>

    
    <div class="header-center">
      <h1>Report Tecnico Dosimetrico</h1>
      <div class="subtitle">Terapia ipertiroidismo con Iodio-131</div>
      <div class="subtitle">Metodo dosimetrico personalizzato – Modello cinetico</div>
    </div>


<div class="header-logo-right" id="logo-right"></div>

  </div>

  <div class="meta">
    Data report: <strong>${today}</strong>
  </div>

  <!-- SEZIONE 1: DATI PAZIENTE -->
  <h2>1. Dati del paziente</h2>

  <table>
    <tr>
      <th>ID Paziente</th>
      <th>Cognome</th>
      <th>Nome</th>
      <th>Data di nascita</th>
    </tr>
    <tr>
      <td>${patient.id}</td>
      <td>${patient.cognome}</td>
      <td>${patient.nome}</td>
      <td>${patient.dob}</td>
    </tr>
  </table>

  <p class="small">
    Patologia: <strong>${patient.patologia}</strong>
  </p>

  <!-- SEZIONE 2: ACQUISIZIONI -->
  <h2>2. Somministrazione per lo studio cinetico</h2>

<p class="small">
  Attività somministrata per lo studio cinetico:
  <strong>${A_admin_probe.toFixed(2)} MBq</strong><br>
  Data e ora di somministrazione (t₀):
  <strong>${t0_fmt}</strong>
</p>



  <!-- SEZIONE 3: GRAFICO E PARAMETRI -->
  <h2>3. Curva uptake-tempo e parametri di fitting</h2>

  <div class="chart-container">
    <h3>Grafico: Uptake frazionale Normalizzato vs Tempo</h3>
    ${chartSVG}
  </div>

  <table>
    <tr>
      <th>Uptake massimo (Umax)</th>
      <th>Tempo a Umax (Tmax)</th>
      <th>Emivita efficace (Teff)</th>
      <th>Massa target</th>
      <th>TIA frazionale [h]</th>
    </tr>
    <tr>
      <td>${(d.Umax * 100).toFixed(1)} %</td>
      <td>${d.tUmax.toFixed(2)} h</td>
      <td>${d.Teff.toFixed(2)} h</td>
      <td>${m > 0 ? m.toFixed(2) + " g" : "—"}</td>
      <td>${d.TIA.toFixed(2)} h</td>
    </tr>
  </table>

  <!-- SEZIONE 4: SINTESI DOSIMETRICA -->
  <h2>4. Sintesi dosimetrica</h2>

  <div class="grid">
    <div class="card">
      <div class="card-title">Dose al target prescritta</div>
      <div class="card-value" style="color:#1d4ed8;">
        ${Dt > 0 ? Dt.toFixed(0) : "—"}
        <span class="unit">Gy</span>
      </div>
    </div>

    <div class="card">
      <div class="card-title">Attività suggerita</div>
      <div class="card-value" style="color:${colorFor(A_sugg)};">
        ${A_sugg > 0 ? A_sugg.toFixed(0) : "—"}
        <span class="unit">MBq</span>
      </div>
    </div>

    <div class="card">
      <div class="card-title">Attività somministrata</div>
      <div class="card-value" style="color:${colorFor(A_somm)};">
        ${A_somm > 0 ? A_somm.toFixed(0) : "—"}
        <span class="unit">MBq</span>
      </div>
    </div>

    <div class="card">
      <div class="card-title">Dose stimata</div>
      <div class="card-value" style="color:#1d4ed8;">
        ${DoseCalc > 0 ? DoseCalc.toFixed(2) : "—"}
        <span class="unit">Gy</span>
      </div>
    </div>
  </div>

  <!-- SEZIONE 5: FIRME -->
  <h2>5. Firme</h2>

  <div class="signatures">
    <div class="sign">
      <span class="sign-label" contenteditable="true" spellcheck="false">Specialista in Fisica Medica</span>
      <span class="sign-field" contenteditable="true" spellcheck="false" data-placeholder="Digitare Nome e Cognome"></span>
    </div>

    <div class="sign">
      <span class="sign-label" contenteditable="true" spellcheck="false">Medico Nucleare</span>
      <span class="sign-field" contenteditable="true" spellcheck="false" data-placeholder="Digitare Nome e Cognome"></span>
    </div>

    <div class="sign">
      <span class="sign-label" contenteditable="true" spellcheck="false">TSRM</span>
      <span class="sign-field" contenteditable="true" spellcheck="false" data-placeholder="Digitare Nome e Cognome"></span>
    </div>
  </div>

</div>

<script>
  function updateLogos() {
    const selected =
      document.querySelector('input[name="hospital"]:checked')?.value
      || "mauriziano";

    const logos = {
      mauriziano: {
        left:  "logo-mauriziano.jpg",
        right: "logo-mauriziano.jpg"
      },
      sanluigi: {
        left:  "logo-sanluigi.png",
        right: "logo-sanluigi.png"
      }
    };

    const boxL = document.getElementById("logo-left");
    const boxR = document.getElementById("logo-right");

    if (boxL) {
      boxL.innerHTML =
        '<img src="' + logos[selected].left + '"' +
        ' style="max-height:80px; max-width:100%; object-fit:contain;">';
    }

    if (boxR) {
      boxR.innerHTML =
        '<img src="' + logos[selected].right + '"' +
        ' style="max-height:80px; max-width:100%; object-fit:contain;">';
    }
  }

  document
    .querySelectorAll('input[name="hospital"]')
    .forEach(r => r.addEventListener("change", updateLogos));

  updateLogos(); // init
  
  
    function buildReportFilename() {
    const cognome = "${patient.cognome}".replace(/\s+/g, "_");
    const nome    = "${patient.nome}".replace(/\s+/g, "_");
    const ts      = new Date().toISOString().slice(0,16).replace(/[T:]/g, "-");

    return "dosimetria_" + cognome + "_" + nome + "_" + ts;
  }
    function printWithFilename() {
    const filename = buildReportFilename();

    // salva il titolo originale
    const oldTitle = document.title;

    // imposta titolo = nome file PDF
    document.title = filename;

    // stampa
    window.print();

    // ripristina il titolo (buona pratica)
    setTimeout(() => {
      document.title = oldTitle;
    }, 500);
  }
  
</script>




</body>
</html>
`;

  return html;
}




function generateReport(){
  if (!STATE || !STATE.d){
    alert("Eseguire prima il fitting");
    return;
  }
  const html = buildReportHTML();
  if (html) {
    openReportHTML(html);
  }
}

function openReportHTML(html){
  const w = window.open("", "_blank");
  w.document.open();
  w.document.write(html);
  w.document.close();
}



function updateAreaUnitLabel() {
  const isCm = el.axisUnit.checked;
  const unit = isCm ? "cm²" : "mm²";
  document.querySelectorAll(".area-unit-label")
    .forEach(s => s.textContent = unit);
}




function updateAxisPlaceholders() {
  const isCm = el.axisUnit && el.axisUnit.checked;

  const ex = isCm
    ? { L: "es. 2.2", W: "es. 2.0", D: "= W (cm)" }
    : { L: "es. 22",  W: "es. 20",  D: "= W (mm)" };

  ["L_R","W_R","D_R","L_L","W_L","D_L"].forEach(id => {
    const input = el[id];
    if (!input) return;

    if (id.startsWith("D_")) input.placeholder = ex.D;
    else if (id.startsWith("L_")) input.placeholder = ex.L;
    else if (id.startsWith("W_")) input.placeholder = ex.W;
  });
  
  // Aggiorna anche i placeholder delle aree
  updateAreaPlaceholders();
}

/**
 * Aggiorna i placeholder e le etichette dei campi area in base all'unità di misura
 */
function updateAreaPlaceholders() {
  const isCm = el.axisUnit && el.axisUnit.checked;
  const unit = isCm ? "cm²" : "mm²";
  const exampleValue = isCm ? "es. 3.5" : "es. 350";
  
  // Aggiorna placeholder campi area
  if (el.Area_R) {
    el.Area_R.placeholder = exampleValue;
  }
  if (el.Area_L) {
    el.Area_L.placeholder = exampleValue;
  }
  
  // Aggiorna le etichette unità nell'HTML
  document.querySelectorAll('.area-unit-label').forEach(label => {
    label.textContent = unit;
  });
  
  console.log(`[updateAreaPlaceholders] Unità aree aggiornata: ${unit}`);
}


window.addEventListener("DOMContentLoaded", () => {
  // Listener per cambio unità di misura assi
  if (el.axisUnit) {
    el.axisUnit.addEventListener("change", () => {
      console.log("[axisUnit] cambiata unità:", el.axisUnit.checked ? "cm" : "mm");
	  updateAreaUnitLabel();
      updateAxisPlaceholders();
      updateMass();
    });
  }
  // Listener per cambio metodo calcolo massa
  if (el.massMethod) {
    el.massMethod.addEventListener("change", () => {
      console.log("[massMethod] cambiato metodo:", el.massMethod.checked ? "Gold Standard" : "Vintage");
      toggleMassMethod();
    });
  }
  
  // Inizializzazione interfaccia
  updateAxisPlaceholders();
  toggleMassMethod(); // Imposta visibilità campi area in base al metodo iniziale
  updateMeasureUI();
  
  // 3 righe misure iniziali
  for (let i = 0; i < 3; i++) {
    addRow();
  }
});







function syncDateToStd(timeRoiInput, timeStdInput) {
  if (!timeRoiInput || !timeStdInput) return;

  let _lastCheckedDate = "";
  let _debounceTimer = null;

  function handleRoiChange() {
    if (!timeRoiInput.value) return;

    const [roiDate, roiTime] = timeRoiInput.value.split("T");
    if (!roiDate || roiDate.length < 10) return;

    // Evita lookup ripetuti per la stessa data
    if (roiDate === _lastCheckedDate) return;
    _lastCheckedDate = roiDate;

    // Debounce: aspetta 300ms per evitare chiamate multiple durante input
    clearTimeout(_debounceTimer);
    _debounceTimer = setTimeout(async () => {
      console.log("[syncDateToStd] Cerco capsula per data:", roiDate);

      const row = timeRoiInput.closest("tr");
      const capsule = await fetchReferenceCapsule(roiDate);

      if (capsule) {
        // Auto-popola i campi STD dalla capsula di riferimento
        timeStdInput.value = capsule.tempo_std ? capsule.tempo_std.slice(0, 16) : `${roiDate}T${roiTime || "00:00"}`;
        const stdInput = row.querySelector(".std");
        const bgStdInput = row.querySelector(".bg-std");
        if (stdInput && capsule.conteggi_std != null) stdInput.value = capsule.conteggi_std;
        if (bgStdInput && capsule.fondo_std != null) bgStdInput.value = capsule.fondo_std;
        console.log(`[syncDateToStd] Capsula trovata per ${roiDate}: STD=${capsule.conteggi_std}, fondo=${capsule.fondo_std}`);
        showToast(`Capsula di riferimento caricata per il ${roiDate}`, "success", 3000);
      } else {
        // Nessuna capsula trovata: comportamento originale (copia data)
        if (!timeStdInput.value) {
          timeStdInput.value = `${roiDate}T${roiTime || "00:00"}`;
        } else {
          const stdTime = timeStdInput.value.split("T")[1] || "00:00";
          timeStdInput.value = `${roiDate}T${stdTime}`;
        }
      }
    }, 300);
  }

  // Ascolta sia 'change' (blur) sia 'input' (in tempo reale)
  timeRoiInput.addEventListener("change", handleRoiChange);
  timeRoiInput.addEventListener("input", handleRoiChange);
}

/**
 * Cerca nel DB se esiste una misura della capsula di riferimento (STD) per la data specificata.
 * La capsula e' uguale per tutti i pazienti nella stessa seduta/giorno.
 * @param {string} date - Data in formato YYYY-MM-DD
 * @returns {Object|null} - { tempo_std, conteggi_std, fondo_std } oppure null
 */
async function fetchReferenceCapsule(date) {
  try {
    const response = await fetch(API_BASE + "/reference-capsule?date=" + encodeURIComponent(date), { cache: "no-store" });
    if (!response.ok) return null;
    const data = await response.json();
    if (data.found) {
      return data.capsule;
    }
    return null;
  } catch (e) {
    console.warn("[fetchReferenceCapsule] Errore:", e);
    return null;
  }
}

/**
 * Propaga i dati della capsula di riferimento a tutti i pazienti della stessa seduta (stessa data).
 * Viene chiamata dopo il salvataggio delle misure se contengono dati STD.
 * @param {string} date - Data in formato YYYY-MM-DD
 * @param {string} tempo_std - Timestamp completo della misura STD
 * @param {number} conteggi_std - Conteggi della capsula
 * @param {number} fondo_std - Fondo della capsula
 */
async function propagateReferenceCapsule(date, tempo_std, conteggi_std, fondo_std) {
  try {
    const response = await fetch(API_BASE + "/propagate-capsule", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date, tempo_std, conteggi_std, fondo_std }),
    });
    if (!response.ok) {
      console.warn("[propagateReferenceCapsule] Errore HTTP:", response.status);
      return;
    }
    const result = await response.json();
    if (result.updated > 0) {
      console.log(`[propagateReferenceCapsule] Capsula propagata a ${result.updated} misure di altri pazienti`);
      showToast(`Capsula propagata a ${result.updated} misure nella stessa seduta`, "info", 3000);
    }
  } catch (e) {
    console.warn("[propagateReferenceCapsule] Errore:", e);
  }
}




// ====================================================
// SAVE JSON - VERSIONE AGGIORNATA CON NUOVI CAMPI 3.0
// ====================================================
function saveJSON(){

  const measures = [];

  // Salva tutte le righe di misure
  el.table.querySelectorAll("tr").forEach(row => {
    const tempoROI = row.querySelector(".time-roi")?.value ?? "";
    const tempoSTD = row.querySelector(".time-std")?.value ?? "";
    const thy = row.querySelector(".thy")?.value ?? "";
    const fondo_tiroide  = row.querySelector(".bg-thy")?.value ?? "";
    const cpm_standard   = row.querySelector(".std")?.value ?? "";
    const fondo_standard = row.querySelector(".bg-std")?.value ?? "";

    // Salva solo righe con almeno un campo compilato
    if (tempoROI || tempoSTD || thy || fondo_tiroide || cpm_standard || fondo_standard) {
      measures.push({
        tempoROI,
        tempoSTD,
        thy,
        fondo_tiroide,
        cpm_standard,
        fondo_standard
      });
    }
  });

  // Calcola massa tiroidea attuale
  const massa_g = updateMass();

  // Leggi dose target e attività somministrata per calcolo dose
  const Dt_value = el.Dt?.value || null;
  const A_given_value = $("A_given")?.value || null;
  const Dose_calc_text = $("Dose_calc")?.textContent || null;

  // Costruisci oggetto dati completo
  const data = {
    version: "3.1",  // ← AGGIORNATA versione per nuovi campi
    timestamp: new Date().toISOString(),
    
    // Configurazione sistema
    config: {
      axisUnit: el.axisUnit ? (el.axisUnit.checked ? "cm" : "mm") : "cm",
      // ← NUOVO: salva stato toggle metodo massa
      massMethod: el.massMethod ? (el.massMethod.checked ? "gold" : "vintage") : "gold"
    },
    
    // Dati paziente
    patient: {
      id: el.patID?.value || null,
      nome: el.nome?.value || null,
      cognome: el.cognome?.value || null,
      data_nascita: el.dob?.value || null,
      patologia: el.patologia?.value || null,
      attivita_somministrata_MBq: el.Aadmin?.value || null,
      data_ora_somministrazione: el.t0?.value || null,
      lobi: {
        destro: [
          el.L_R?.value || null, 
          el.W_R?.value || null, 
          el.D_R?.value || null
        ],
        sinistro: [
          el.L_L?.value || null, 
          el.W_L?.value || null, 
          el.D_L?.value || null
        ],
        // ← NUOVO: salva aree misurate per metodo vintage
        destro_area: el.Area_R?.value || null,
        sinistro_area: el.Area_L?.value || null
      },
      massa_tiroidea_g: massa_g > 0 ? massa_g : null
    },
    
    // Misure
    misure: measures,
    
    // Parametri di fitting
    fit_parametri: STATE ? STATE.p : null,
    
    // Parametri dosimetrici
    parametri_dosimetrici: STATE ? STATE.d : null,
    
    // Dosimetria terapeutica
    dosimetria: {
      dose_target_Gy: Dt_value,
      attivita_terapeutica_suggerita_MBq: el.Asugg?.textContent !== "—" ? el.Asugg.textContent : null,
      attivita_somministrata_MBq: A_given_value,
      dose_assorbita_calcolata_Gy: Dose_calc_text !== "—" ? Dose_calc_text : null,
      dose_globale_stimata_Gy: window.LAST_DOSE_GY || null
    }
  };

  console.log("[saveJSON] Dati completi esportati", data);

  // Download file
  const blob = new Blob(
    [JSON.stringify(data, null, 2)],
    { type: "application/json" }
  );

  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);

  const cognome = (el.cognome?.value || "Paziente").replace(/\s+/g,"_");
  const nome = (el.nome?.value || "X").replace(/\s+/g,"_");
  const timestamp = new Date().toISOString().slice(0,16).replace(/[T:]/g,"-");

  a.download = `dosimetria_${cognome}_${nome}_${timestamp}.json`;
  a.click();

  console.log("[saveJSON] File JSON completo generato e scaricato");
}




//============================================
//      LOAD JSON - VERSIONE AGGIORNATA CON NUOVI CAMPI
//==========================================
function loadJSON(file) {
  const reader = new FileReader();

  reader.onload = e => {
    try {
      const data = JSON.parse(e.target.result);
      
      console.log("[loadJSON] Inizio caricamento dati...", data);

      // =====================
      // CONFIGURAZIONE SISTEMA
      // =====================
      if (data.config) {
        // UnitÃ  di misura assi
        if (data.config.axisUnit) {
          if (el.axisUnit) {
            el.axisUnit.checked = (data.config.axisUnit === "cm");
            updateAxisPlaceholders();
          }
        }
        
        // ← NUOVO: ripristina metodo calcolo massa
        if (data.config.massMethod) {
          if (el.massMethod) {
            el.massMethod.checked = (data.config.massMethod === "gold");
            toggleMassMethod(); // Aggiorna UI in base al metodo
          }
        }
      }

      // =====================
      // DATI PAZIENTE
      // =====================
      if (data.patient) {
        el.patID.value = data.patient.id || "";
        el.nome.value = data.patient.nome || "";
        el.cognome.value = data.patient.cognome || "";
        el.dob.value = data.patient.data_nascita || "";

        el.Aadmin.value = data.patient.attivita_somministrata_MBq || "";
        el.t0.value = data.patient.data_ora_somministrazione || "";

        el.patologia.value = data.patient.patologia || "basedow";

        // Lobi - assi
        if (data.patient.lobi) {
          if (data.patient.lobi.destro) {
            [el.L_R.value, el.W_R.value, el.D_R.value] = 
              data.patient.lobi.destro.map(v => v || "");
          }
          if (data.patient.lobi.sinistro) {
            [el.L_L.value, el.W_L.value, el.D_L.value] = 
              data.patient.lobi.sinistro.map(v => v || "");
          }
          
          // ← NUOVO: ripristina aree misurate
          if (data.patient.lobi.destro_area && el.Area_R) {
            el.Area_R.value = data.patient.lobi.destro_area;
          }
          if (data.patient.lobi.sinistro_area && el.Area_L) {
            el.Area_L.value = data.patient.lobi.sinistro_area;
          }
        }

        updateMeasureUI();
        updateMass();
      }

      // =====================
      // MISURE
      // =====================
      el.table.innerHTML = "";

      if (data.misure && data.misure.length > 0) {
        data.misure.forEach(m => {
          addRow();
          const row = el.table.lastElementChild;

          row.querySelector(".time-roi").value = m.tempoROI || "";
          row.querySelector(".time-std").value = m.tempoSTD || "";
          row.querySelector(".thy").value = m.thy || "";
          row.querySelector(".bg-thy").value = m.fondo_tiroide || "";
          row.querySelector(".std").value = m.cpm_standard || "";
          row.querySelector(".bg-std").value = m.fondo_standard || "";
        });
      } else {
        // Se non ci sono misure, aggiungi 3 righe vuote
        for (let i = 0; i < 3; i++) addRow();
      }

      // =====================
      // DOSIMETRIA (se presente)
      // =====================
      if (data.dosimetria) {
        if (data.dosimetria.dose_target_Gy) {
          el.Dt.value = data.dosimetria.dose_target_Gy;
        }
        if (data.dosimetria.attivita_somministrata_MBq) {
          const A_given = $("A_given");
          if (A_given) A_given.value = data.dosimetria.attivita_somministrata_MBq;
        }
      }

      console.log("[loadJSON] Dati caricati nella UI");

      // =====================
      // AUTO-CALCOLO
      // =====================
      
      // 1. Esegui fitting se ci sono misure valide
      setTimeout(() => {
        const hasValidMeasures = Array.from(el.table.querySelectorAll("tr")).some(row => {
          return row.querySelector(".time-roi")?.value && 
                 row.querySelector(".thy")?.value;
        });

        if (hasValidMeasures) {
          console.log("[loadJSON] Lancio fitting automatico...");
          runFit();

          // 2. Calcola attività terapeutica se c'è dose target
          setTimeout(() => {
            if (STATE && STATE.d && el.Dt.value) {
              console.log("[loadJSON] Calcolo attività terapeutica...");
              calcTherapy();
            }

            // 3. Calcola dose se c'è attività somministrata
            setTimeout(() => {
              const A_given = $("A_given");
              if (STATE && STATE.d && A_given && A_given.value) {
                console.log("[loadJSON] Calcolo dose assorbita...");
                calcolaDose();
              }

              console.log("[loadJSON] ✅ Caricamento completato con successo!");
              
              // Notifica all'utente
              alert("Dati caricati con successo!\n\n" +
                    "✓ Paziente e misure ripristinati\n" +
                    (STATE ? "✓ Fitting eseguito\n" : "") +
                    (el.Asugg.textContent !== "—" ? "✓ Attività terapeutica calcolata\n" : "") +
                    (window.LAST_DOSE_GY ? "✓ Dose assorbita calcolata" : ""));

            }, 300);
          }, 300);
        } else {
          console.log("[loadJSON] Nessuna misura valida, skip fitting");
          alert("Dati paziente caricati.\nAggiungi le misure per eseguire il fitting.");
        }
      }, 200);

    } catch (error) {
      console.error("[loadJSON] Errore durante il caricamento:", error);
      alert("Errore nel caricamento del file JSON.\nVerifica che il file sia valido.");
    }
  };
  // Aggiorna placeholder e validazione aree
  updateAreaPlaceholder();
  if (document.getElementById('Area_R').value) validateArea('R');
  if (document.getElementById('Area_L').value) validateArea('L');
  reader.readAsText(file);
}


// =======================================================
// RADIOPROTEZIONE – CALCOLO GIORNI E GENERAZIONE HTML
// =======================================================


/**
 * Calcolo giorni di osservazione Radioprotezione
 * Formula Excel:
 * = 0,00318 * LN(C30)^4,641
 * dove C30 = Attività somministrata [MBq]
 */
function calcolaGiorniRadioprotezione(A_MBq) {

  // parametri da Excel
  const A = 0.00318;
  const B = 4.641;

  // controlli minimi
  if (typeof A_MBq !== "number" || isNaN(A_MBq) || A_MBq <= 0) {
    console.warn("[RP] Attività non valida:", A_MBq);
    return null;
  }

  const lnA = Math.log(A_MBq);

  if (!isFinite(lnA) || lnA <= 0) {
    console.warn("[RP] LN(A_MBq) non valido:", lnA);
    return null;
  }

  // formula Excel pura
  const giorniRaw = A * Math.pow(lnA, B);

  // criterio conservativo → arrotondamento per eccesso
  const giorni = Math.ceil(giorniRaw);

  console.log(
    `[RP] Excel-fit\n` +
    `  Attività = ${A_MBq} MBq\n` +
    `  ln(A)    = ${lnA.toFixed(4)}\n` +
    `  giorni   = ${giorni}`
  );

  return giorni;
}



const RP_FIT = {
  A: 0.003180,   // 0.3180E-02
  B: 4.641      // 0.4641E+01
};

/**
 * Calcola i giorni di osservazione delle norme di Radioprotezione
 * Formula: Y = A * (ln(X))^B
 * X = Attività somministrata [MBq]
 */
function calcolaGiorniRadioprotezione(A_MBq) {
  if (!A_MBq || A_MBq <= 0) return null;

  const lnX = Math.log(A_MBq);
  if (lnX <= 0) return null;

  const giorni = RP_FIT.A * Math.pow(lnX, RP_FIT.B);

  // orientamento conservativo → arrotondamento per eccesso
  return Math.ceil(giorni);
}

/**
 * Apre la pagina Radioprotezione.html
 * e compila automaticamente i giorni
 */
function generaIstruzioniRadioprotezione() {

  // 🔑 attività terapeutica reale (atto clinico)
  const A_MBq = num(document.getElementById("A_given")?.value);

  if (!A_MBq || A_MBq <= 0) {
    alert("Inserire l’attività terapeutica effettivamente somministrata (MBq)");
    return;
  }

  const giorniRP = calcolaGiorniRadioprotezione(A_MBq);

  if (!giorniRP) {
    alert("Errore nel calcolo dei giorni di radioprotezione");
    return;
  }

  console.log(`[RP] Attività somministrata = ${A_MBq} MBq`);
  console.log(`[RP] Giorni RP = ${giorniRP}`);

 window.open(
  `Radioprotezione.html?giorniRP=${encodeURIComponent(giorniRP)}&nome=${encodeURIComponent(el.nome.value)}&cognome=${encodeURIComponent(el.cognome.value)}`,
  "_blank"
);
}


// =======================================================
// DARK / LIGHT MODE
// =======================================================

/**
 * Inizializza il toggle dark/light mode.
 * Il CSS è dark-first: nessuna classe = dark, classe .light = tema chiaro.
 * Preferenza salvata in sessionStorage per la sessione corrente.
 */
function initDarkMode() {
  const btn = document.getElementById("darkModeToggle");
  if (!btn) return;

  // Determina tema iniziale: default dark, salvo preferenza esplicita light
	const saved = sessionStorage.getItem("colorScheme") || "light";
	const isLight = saved === "light";
	
  applyColorScheme(!isLight); // true = dark

  btn.addEventListener("click", () => {
    const currentlyLight = document.documentElement.classList.contains("light");
    applyColorScheme(currentlyLight); // se ora è light → passa a dark, e viceversa
  });
}

/**
 * @param {boolean} dark - true = tema scuro, false = tema chiaro
 */
function applyColorScheme(dark) {
  document.documentElement.classList.toggle("light", !dark);
  sessionStorage.setItem("colorScheme", dark ? "dark" : "light");

  const btn = document.getElementById("darkModeToggle");
  if (btn) btn.textContent = dark ? "☀️" : "🌙";
}

window.initDarkMode = initDarkMode;
