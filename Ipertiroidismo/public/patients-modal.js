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
    const response = await fetch(`${API_BASE}/patients`);
    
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
        <td>
          <button class="modal-load-btn" onclick="event.stopPropagation(); loadPatientFromModal(${p.id})">
            Carica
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
