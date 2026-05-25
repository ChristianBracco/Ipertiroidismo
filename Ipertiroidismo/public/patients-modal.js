/**
 * MODALE LISTA PAZIENTI
 * 
 * Gestisce apertura/chiusura modale e caricamento pazienti
 */

// API_BASE è già definito in api-client.js

let modalPatientsData = [];

// ============================================
// APERTURA/CHIUSURA MODALE
// ============================================

/**
 * Apre modale e carica lista pazienti
 */
async function openPatientsModal() {
  const modal = document.getElementById("patientsModal");
  modal.style.display = "flex";
  
  // Carica pazienti
  await loadModalPatients();
  
  // Focus su search
  setTimeout(() => {
    document.getElementById("modalSearchInput").focus();
  }, 100);
  
  // Gestione ESC per chiusura
  document.addEventListener("keydown", handleModalEscape);
  
  // Gestione click overlay
  modal.addEventListener("click", handleModalOverlayClick);
}

/**
 * Chiude modale
 */
function closePatientsModal() {
  const modal = document.getElementById("patientsModal");
  modal.style.display = "none";
  
  // Pulisce search
  document.getElementById("modalSearchInput").value = "";
  
  // Rimuove event listeners
  document.removeEventListener("keydown", handleModalEscape);
  modal.removeEventListener("click", handleModalOverlayClick);
}

/**
 * Chiude con ESC
 */
function handleModalEscape(e) {
  if (e.key === "Escape") {
    closePatientsModal();
  }
}

/**
 * Chiude con click fuori dal modale
 */
function handleModalOverlayClick(e) {
  if (e.target.id === "patientsModal") {
    closePatientsModal();
  }
}

// ============================================
// CARICAMENTO PAZIENTI
// ============================================

/**
 * Carica lista pazienti da API
 */
async function loadModalPatients() {
  try {
    const response = await fetch(`${API_BASE}/patients`, { cache: "no-store" });
    
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    
    modalPatientsData = await response.json();
    renderModalPatients(modalPatientsData);
    
  } catch (error) {
    console.error("[loadModalPatients] Errore:", error);
    alert("Errore nel caricamento dei pazienti");
  }
}

/**
 * Renderizza tabella pazienti nel modale
 */
function renderModalPatients(patients) {
  const tbody = document.getElementById("modalPatientsBody");
  const emptyState = document.getElementById("modalEmptyState");
  
  if (patients.length === 0) {
    tbody.innerHTML = "";
    emptyState.style.display = "block";
    return;
  }
  
  emptyState.style.display = "none";
  
  tbody.innerHTML = patients.map(p => {
    const status = getModalPatientStatus(p);
    const fullName = `${escapeHtml(p.nome)} ${escapeHtml(p.cognome)}`;
    
    return `
      <tr onclick="loadPatientFromModal(${p.id})">
        <td><strong>${escapeHtml(p.patient_id)}</strong></td>
        <td>${escapeHtml(p.cognome)} ${escapeHtml(p.nome)}</td>
        <td>
          <span class="modal-badge modal-badge-${p.patologia}">
            ${p.patologia === 'basedow' ? 'Basedow' : 'Nodulo'}
          </span>
        </td>
        <td>${p.num_misure || 0}/3+</td>
        <td>
          <span class="modal-badge ${status.class}">
            ${status.label}
          </span>
        </td>
        <td style="display:flex; gap:6px;">
          <button class="modal-load-btn" onclick="event.stopPropagation(); loadPatientFromModal(${p.id})">
            Carica
          </button>
          <button class="modal-delete-btn" onclick="event.stopPropagation(); confirmDeletePatient(${p.id}, '${fullName.replace(/'/g, "\\'")}')">
            🗑️
          </button>
        </td>
      </tr>
    `;
  }).join("");
}

/**
 * Determina stato paziente
 */
function getModalPatientStatus(patient) {
  const numMisure = patient.num_misure || 0;
  const hasDosimetry = patient.Umax !== null && patient.Umax !== undefined;
  
  if (hasDosimetry && numMisure >= 3) {
    return { label: "Completo", class: "modal-badge-complete" };
  }
  
  if (numMisure >= 3) {
    return { label: "Pronto", class: "modal-badge-partial" };
  }
  
  return { label: "In acquisizione", class: "modal-badge-incomplete" };
}

/**
 * Filtra pazienti in base a ricerca
 */
function filterModalPatients() {
  const query = document.getElementById("modalSearchInput").value.toLowerCase();
  
  if (!query) {
    renderModalPatients(modalPatientsData);
    return;
  }
  
  const filtered = modalPatientsData.filter(p => {
    return (
      p.patient_id.toLowerCase().includes(query) ||
      p.cognome.toLowerCase().includes(query) ||
      p.nome.toLowerCase().includes(query)
    );
  });
  
  renderModalPatients(filtered);
}

// ============================================
// AZIONI
// ============================================

/**
 * Carica paziente selezionato
 */
function loadPatientFromModal(id) {
  closePatientsModal();
  
  // Aggiorna URL e ricarica pagina
  window.location.href = `/?patient_id=${id}`;
}

/**
 * Crea nuovo caso
 */
function createNewCaseFromModal() {
  closePatientsModal();
  
  // Pulisce form e ricarica pagina
  window.location.href = "/";
}

// ============================================
// ELIMINAZIONE PAZIENTE (DANGER ZONE)
// ============================================

/**
 * Mostra dialog di conferma "danger zone" per eliminare un paziente.
 * L'utente deve digitare "ELIMINA PAZIENTE NOME COGNOME" per confermare.
 */
function confirmDeletePatient(id, fullName) {
  // Mostra la modale danger zone
  const expectedPhrase = `ELIMINA PAZIENTE ${fullName.toUpperCase()}`;
  
  // Crea overlay danger zone
  const overlay = document.createElement("div");
  overlay.id = "dangerZoneOverlay";
  overlay.className = "danger-zone-overlay";
  overlay.innerHTML = `
    <div class="danger-zone-container">
      <div class="danger-zone-header">
        <span class="danger-zone-icon">⚠️</span>
        <h2>Zona pericolosa</h2>
      </div>
      
      <div class="danger-zone-body">
        <p>Stai per eliminare <strong>${fullName}</strong> e tutti i dati associati (misure, dosimetria).</p>
        <p class="danger-zone-warning">Questa azione è <strong>irreversibile</strong>.</p>
        
        <label class="danger-zone-label">
          Per confermare, digita: <code>${expectedPhrase}</code>
        </label>
        <input 
          type="text" 
          id="dangerZoneInput" 
          class="danger-zone-input"
          placeholder="Digita la frase di conferma..."
          autocomplete="off"
          spellcheck="false">
        
        <div class="danger-zone-actions">
          <button class="btn btn-outline" onclick="closeDangerZone()">Annulla</button>
          <button class="btn btn-danger" id="dangerZoneConfirmBtn" disabled onclick="executeDeletePatient(${id})">
            🗑️ Elimina definitivamente
          </button>
        </div>
      </div>
    </div>
  `;
  
  document.body.appendChild(overlay);
  
  // Focus sull'input
  setTimeout(() => {
    const input = document.getElementById("dangerZoneInput");
    input.focus();
    
    // Abilita il pulsante solo quando la frase è corretta
    input.addEventListener("input", () => {
      const btn = document.getElementById("dangerZoneConfirmBtn");
      if (input.value.trim().toUpperCase() === expectedPhrase) {
        btn.disabled = false;
        btn.classList.add("btn-danger-active");
      } else {
        btn.disabled = true;
        btn.classList.remove("btn-danger-active");
      }
    });
    
    // Conferma con Enter se la frase è corretta
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        const btn = document.getElementById("dangerZoneConfirmBtn");
        if (!btn.disabled) {
          executeDeletePatient(id);
        }
      }
    });
  }, 100);
}

/**
 * Chiude la modale danger zone
 */
function closeDangerZone() {
  const overlay = document.getElementById("dangerZoneOverlay");
  if (overlay) overlay.remove();
}

/**
 * Esegue l'eliminazione del paziente
 */
async function executeDeletePatient(id) {
  try {
    if (typeof window.ignoreLocalNotifications === "function") {
      window.ignoreLocalNotifications(1);
    }
    const response = await fetch(`${API_BASE}/patients/${id}`, {
      method: "DELETE",
      cache: "no-store",
    });
    
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    
    closeDangerZone();
    
    // Ricarica lista pazienti nella modale
    await loadModalPatients();
    
    // Se il paziente eliminato era quello corrente, resetta
    if (CURRENT_PATIENT_ID === id) {
      window.location.href = "/";
    }
    
  } catch (error) {
    console.error("[deletePatient] Errore:", error);
    alert("Errore durante l'eliminazione del paziente");
  }
}

// ============================================
// UTILITY
// ============================================

function escapeHtml(text) {
  if (!text) return "";
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

// ============================================
// ESPORTA FUNZIONI GLOBALI
// ============================================

window.openPatientsModal = openPatientsModal;
window.closePatientsModal = closePatientsModal;
window.filterModalPatients = filterModalPatients;
window.loadPatientFromModal = loadPatientFromModal;
window.createNewCaseFromModal = createNewCaseFromModal;
window.confirmDeletePatient = confirmDeletePatient;
window.closeDangerZone = closeDangerZone;
window.executeDeletePatient = executeDeletePatient;
