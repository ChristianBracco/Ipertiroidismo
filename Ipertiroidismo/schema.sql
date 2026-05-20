-- ============================================
-- SCHEMA DATABASE DOSIMETRIA 131I
-- Gestione casi ipertiroidismo con misure incrementali
-- ============================================

-- Tabella pazienti con dati anagrafici e configurazione
CREATE TABLE IF NOT EXISTS patients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id TEXT NOT NULL UNIQUE,  -- ID ospedaliero
  cognome TEXT NOT NULL,
  nome TEXT NOT NULL,
  data_nascita TEXT,  -- formato ISO: YYYY-MM-DD
  
  -- Configurazione caso
  patologia TEXT CHECK(patologia IN ('basedow', 'nodulo')) DEFAULT 'basedow',
  axis_unit TEXT CHECK(axis_unit IN ('mm', 'cm')) DEFAULT 'cm',
  mass_method TEXT CHECK(mass_method IN ('gold', 'vintage')) DEFAULT 'gold',
  
  -- Anatomia tiroide - lobo destro (in cm, conversione gestita da client)
  L_R REAL,  -- asse craniocaudale
  W_R REAL,  -- asse laterolaterale
  D_R REAL,  -- asse sagittale
  area_R REAL,  -- area misurata (per metodo vintage)
  
  -- Anatomia tiroide - lobo sinistro
  L_L REAL,
  W_L REAL,
  D_L REAL,
  area_L REAL,
  
  -- Somministrazione per dosimetria previsionale
  attivita_admin_MBq REAL,  -- attività somministrata per dosimetria
  data_ora_admin TEXT,  -- timestamp ISO somministrazione
  
  -- Metadata
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Tabella misure di uptake (multiple per paziente, 3-4 a settimana)
CREATE TABLE IF NOT EXISTS measurements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL,
  
  -- Timestamp misure
  tempo_roi TEXT,  -- datetime-local per misura su target
  tempo_std TEXT,  -- datetime-local per misura standard
  
  -- Conteggi ROI target
  conteggi_target REAL,
  fondo_roi REAL,
  
  -- Conteggi standard
  conteggi_std REAL,
  fondo_std REAL,
  
  -- Metadata
  created_at TEXT DEFAULT (datetime('now')),
  
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
);

-- Tabella risultati dosimetrici (calcolati quando misure >= 3)
CREATE TABLE IF NOT EXISTS dosimetry_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL UNIQUE,
  
  -- Parametri fittati
  Umax REAL,
  Teff REAL,  -- ore
  TIA REAL,   -- ore
  
  -- Massa target (calcolata)
  massa_gold_g REAL,
  massa_vintage_g REAL,
  massa_attiva_g REAL,  -- massa usata nel calcolo (dipende da mass_method)
  
  -- Dose e attività
  dose_target_Gy REAL,
  attivita_suggerita_MBq REAL,
  
  -- Attività realmente somministrata e dose risultante
  attivita_somministrata_MBq REAL,
  dose_calcolata_Gy REAL,
  
  -- Formula utilizzata
  formula_simbolica TEXT,
  formula_numerica TEXT,
  
  -- Timestamp calcolo
  calculated_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
);

-- Indici per performance
CREATE INDEX IF NOT EXISTS idx_patients_patient_id ON patients(patient_id);
CREATE INDEX IF NOT EXISTS idx_measurements_patient ON measurements(patient_id);
CREATE INDEX IF NOT EXISTS idx_measurements_created ON measurements(patient_id, created_at);

-- Trigger per aggiornamento timestamp
CREATE TRIGGER IF NOT EXISTS update_patient_timestamp 
AFTER UPDATE ON patients
BEGIN
  UPDATE patients SET updated_at = datetime('now') WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS update_dosimetry_timestamp 
AFTER UPDATE ON dosimetry_results
BEGIN
  UPDATE dosimetry_results SET updated_at = datetime('now') WHERE id = NEW.id;
END;
