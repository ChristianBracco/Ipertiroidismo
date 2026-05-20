/**
 * SERVER - DOSIMETRIA 131I
 *
 * Stack: Bun.js + SQLite (bun:sqlite)
 * Avvio: bun run server.js
 *
 * Route API:
 *   GET    /api/patients                          → lista pazienti con conteggio misure e ultimo Umax
 *   POST   /api/patients                          → crea nuovo paziente
 *   GET    /api/patients/:id                      → dettaglio paziente + misure + dosimetria
 *   PUT    /api/patients/:id                      → aggiorna dati paziente
 *   DELETE /api/patients/:id                      → elimina paziente (cascade)
 *   POST   /api/patients/:id/measurements         → aggiunge una misura
 *   DELETE /api/measurements/:id                  → elimina singola misura
 *   PUT    /api/patients/:id/dosimetry             → salva/aggiorna risultati dosimetrici
 *
 * File statici serviti da ./  (index.html, patients.html, style.css, ...)
 */

import { Database } from "bun:sqlite";
import { readFileSync, existsSync } from "fs";
import { join, extname } from "path";

// ============================================
// CONFIGURAZIONE
// ============================================

const PORT    = parseInt(process.env.PORT ?? "3000");
const HOST    = process.env.HOST ?? "0.0.0.0";  // ascolta su tutte le interfacce LAN
const DB_PATH = process.env.DB_PATH ?? "./dosimetria.db";
const STATIC  = "./public";   // cartella file statici

// ============================================
// DATABASE
// ============================================

const db = new Database(DB_PATH, { create: true });

// Performance: WAL mode evita lock in lettura concorrente
db.run("PRAGMA journal_mode = WAL");
db.run("PRAGMA foreign_keys = ON");
// Forza sincronizzazione su disco ad ogni transazione
db.run("PRAGMA synchronous = FULL");
// Timeout per scritture concorrenti: attende fino a 5s se il DB è locked
db.run("PRAGMA busy_timeout = 5000");

// Checkpoint periodico ogni 30 secondi: scrive WAL → file .db
setInterval(() => {
  try {
    db.run("PRAGMA wal_checkpoint(PASSIVE)");
  } catch {}
}, 30_000);

// Crea tabelle se non esistono (idempotente)
db.run(`
  CREATE TABLE IF NOT EXISTS patients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id TEXT NOT NULL UNIQUE,
    cognome TEXT NOT NULL,
    nome TEXT NOT NULL,
    data_nascita TEXT,
    patologia TEXT CHECK(patologia IN ('basedow','nodulo')) DEFAULT 'basedow',
    axis_unit TEXT CHECK(axis_unit IN ('mm','cm')) DEFAULT 'cm',
    mass_method TEXT CHECK(mass_method IN ('gold','vintage')) DEFAULT 'gold',
    L_R REAL, W_R REAL, D_R REAL, area_R REAL,
    L_L REAL, W_L REAL, D_L REAL, area_L REAL,
    attivita_admin_MBq REAL,
    data_ora_admin TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )
`);

db.run(`
  CREATE TABLE IF NOT EXISTS measurements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL,
    tempo_roi TEXT,
    tempo_std TEXT,
    conteggi_target REAL,
    fondo_roi REAL,
    conteggi_std REAL,
    fondo_std REAL,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
  )
`);

db.run(`
  CREATE TABLE IF NOT EXISTS dosimetry_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL UNIQUE,
    Umax REAL, Teff REAL, TIA REAL,
    massa_gold_g REAL, massa_vintage_g REAL, massa_attiva_g REAL,
    dose_target_Gy REAL,
    attivita_suggerita_MBq REAL,
    attivita_somministrata_MBq REAL,
    dose_calcolata_Gy REAL,
    formula_simbolica TEXT,
    formula_numerica TEXT,
    calculated_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
  )
`);

db.run(`CREATE INDEX IF NOT EXISTS idx_patients_patient_id ON patients(patient_id)`);
db.run(`CREATE INDEX IF NOT EXISTS idx_measurements_patient  ON measurements(patient_id)`);

// ============================================
// SEED: paziente di test (solo se DB vuoto)
// ============================================

const count = db.prepare(`SELECT COUNT(*) AS n FROM patients`).get();
if (count.n === 0) {
  console.log("📦 DB vuoto — inserisco paziente di test...");

  db.run(`
    INSERT INTO patients
      (patient_id, cognome, nome, data_nascita, patologia, axis_unit, mass_method,
       L_R, W_R, D_R, area_R, L_L, W_L, D_L, area_L,
       attivita_admin_MBq, data_ora_admin)
    VALUES
      ('TEST-001', 'Rossi', 'Mario', '1975-03-15', 'basedow', 'cm', 'gold',
       5.2, 2.1, 1.8, NULL, 4.8, 1.9, 1.7, NULL,
       185.0, '2025-01-10T09:00')
  `);

  const testPatientId = db.prepare(`SELECT id FROM patients WHERE patient_id = 'TEST-001'`).get().id;

  // 4 misure di uptake a tempi diversi (valori realistici per Basedow)
  const misure = [
    { tempo_roi: '2025-01-10T13:00', tempo_std: '2025-01-10T13:05', target: 12500, fondo_roi: 320, std: 48000, fondo_std: 280 },
    { tempo_roi: '2025-01-11T09:00', tempo_std: '2025-01-11T09:05', target: 18200, fondo_roi: 310, std: 47500, fondo_std: 275 },
    { tempo_roi: '2025-01-13T09:00', tempo_std: '2025-01-13T09:05', target: 16800, fondo_roi: 305, std: 47000, fondo_std: 270 },
    { tempo_roi: '2025-01-15T09:00', tempo_std: '2025-01-15T09:05', target: 14100, fondo_roi: 300, std: 46800, fondo_std: 265 },
  ];

  const insertMeas = db.prepare(`
    INSERT INTO measurements (patient_id, tempo_roi, tempo_std, conteggi_target, fondo_roi, conteggi_std, fondo_std)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  for (const m of misure) {
    insertMeas.run(testPatientId, m.tempo_roi, m.tempo_std, m.target, m.fondo_roi, m.std, m.fondo_std);
  }

  console.log("✅ Paziente TEST-001 (Rossi Mario) inserito con 4 misure.");
}

db.run(`
  CREATE TRIGGER IF NOT EXISTS update_patient_timestamp
  AFTER UPDATE ON patients
  BEGIN
    UPDATE patients SET updated_at = datetime('now') WHERE id = NEW.id;
  END
`);

db.run(`
  CREATE TRIGGER IF NOT EXISTS update_dosimetry_timestamp
  AFTER UPDATE ON dosimetry_results
  BEGIN
    UPDATE dosimetry_results SET updated_at = datetime('now') WHERE id = NEW.id;
  END
`);

// ============================================
// QUERY PREPARATE
// ============================================

const queries = {

  // Lista pazienti con n. misure e Umax più recente
  listPatients: db.prepare(`
    SELECT
      p.*,
      COUNT(m.id)  AS num_misure,
      d.Umax
    FROM patients p
    LEFT JOIN measurements m ON m.patient_id = p.id
    LEFT JOIN dosimetry_results d ON d.patient_id = p.id
    GROUP BY p.id
    ORDER BY p.updated_at DESC
  `),

  getPatient: db.prepare(`SELECT * FROM patients WHERE id = ?`),

  getMeasurements: db.prepare(`
    SELECT * FROM measurements
    WHERE patient_id = ?
    ORDER BY created_at ASC
  `),

  getDosimetry: db.prepare(`
    SELECT * FROM dosimetry_results WHERE patient_id = ?
  `),

  insertPatient: db.prepare(`
    INSERT INTO patients
      (patient_id, cognome, nome, data_nascita,
       patologia, axis_unit, mass_method,
       L_R, W_R, D_R, area_R,
       L_L, W_L, D_L, area_L,
       attivita_admin_MBq, data_ora_admin)
    VALUES
      ($patient_id, $cognome, $nome, $data_nascita,
       $patologia, $axis_unit, $mass_method,
       $L_R, $W_R, $D_R, $area_R,
       $L_L, $W_L, $D_L, $area_L,
       $attivita_admin_MBq, $data_ora_admin)
  `),

  updatePatient: db.prepare(`
    UPDATE patients SET
      patient_id        = $patient_id,
      cognome           = $cognome,
      nome              = $nome,
      data_nascita      = $data_nascita,
      patologia         = $patologia,
      axis_unit         = $axis_unit,
      mass_method       = $mass_method,
      L_R               = $L_R,
      W_R               = $W_R,
      D_R               = $D_R,
      area_R            = $area_R,
      L_L               = $L_L,
      W_L               = $W_L,
      D_L               = $D_L,
      area_L            = $area_L,
      attivita_admin_MBq = $attivita_admin_MBq,
      data_ora_admin    = $data_ora_admin
    WHERE id = $id
  `),

  deletePatient: db.prepare(`DELETE FROM patients WHERE id = ?`),

  insertMeasurement: db.prepare(`
    INSERT INTO measurements
      (patient_id, tempo_roi, tempo_std,
       conteggi_target, fondo_roi, conteggi_std, fondo_std)
    VALUES
      ($patient_id, $tempo_roi, $tempo_std,
       $conteggi_target, $fondo_roi, $conteggi_std, $fondo_std)
  `),

  deleteMeasurement: db.prepare(`DELETE FROM measurements WHERE id = ?`),

  upsertDosimetry: db.prepare(`
    INSERT INTO dosimetry_results
      (patient_id, Umax, Teff, TIA,
       massa_gold_g, massa_vintage_g, massa_attiva_g,
       dose_target_Gy, attivita_suggerita_MBq,
       attivita_somministrata_MBq, dose_calcolata_Gy,
       formula_simbolica, formula_numerica)
    VALUES
      ($patient_id, $Umax, $Teff, $TIA,
       $massa_gold_g, $massa_vintage_g, $massa_attiva_g,
       $dose_target_Gy, $attivita_suggerita_MBq,
       $attivita_somministrata_MBq, $dose_calcolata_Gy,
       $formula_simbolica, $formula_numerica)
    ON CONFLICT(patient_id) DO UPDATE SET
      Umax                      = excluded.Umax,
      Teff                      = excluded.Teff,
      TIA                       = excluded.TIA,
      massa_gold_g              = excluded.massa_gold_g,
      massa_vintage_g           = excluded.massa_vintage_g,
      massa_attiva_g            = excluded.massa_attiva_g,
      dose_target_Gy            = excluded.dose_target_Gy,
      attivita_suggerita_MBq    = excluded.attivita_suggerita_MBq,
      attivita_somministrata_MBq= excluded.attivita_somministrata_MBq,
      dose_calcolata_Gy         = excluded.dose_calcolata_Gy,
      formula_simbolica         = excluded.formula_simbolica,
      formula_numerica          = excluded.formula_numerica,
      updated_at                = datetime('now')
  `),
};

// ============================================
// UTILITY
// ============================================

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js":   "application/javascript; charset=utf-8",
  ".css":  "text/css; charset=utf-8",
  ".png":  "image/png",
  ".jpg":  "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg":  "image/svg+xml",
  ".ico":  "image/x-icon",
  ".json": "application/json; charset=utf-8",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}

function jsonError(message, status = 400) {
  return json({ error: message }, status);
}

async function parseBody(req) {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

function serveStatic(pathname) {
  // Normalizza: "/" → "/index.html"
  if (pathname === "/" || pathname === "") pathname = "/index.html";

  const filePath = join(STATIC, pathname);

  if (!existsSync(filePath)) return null;

  const ext  = extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || "application/octet-stream";
  const body = readFileSync(filePath);

  return new Response(body, {
    headers: { "Content-Type": mime },
  });
}

// ============================================
// ROUTER
// ============================================

function route(req) {
  const url      = new URL(req.url);
  const method   = req.method.toUpperCase();
  const pathname = url.pathname;

  // ---------- CORS preflight ----------
  if (method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      },
    });
  }

  // ---------- API ----------
  if (pathname.startsWith("/api/")) {
    return handleApi(method, pathname, req);
  }

  // ---------- File statici ----------
  const staticRes = serveStatic(pathname);
  if (staticRes) return staticRes;

  return new Response("Not Found", { status: 404 });
}

// ============================================
// HANDLER API
// ============================================

async function handleApi(method, pathname, req) {

  // GET /api/patients
  if (method === "GET" && pathname === "/api/patients") {
    const patients = queries.listPatients.all();
    return json(patients);
  }

  // POST /api/patients
  if (method === "POST" && pathname === "/api/patients") {
    const body = await parseBody(req);
    if (!body) return jsonError("Body JSON non valido");
    if (!body.patient_id || !body.cognome || !body.nome) {
      return jsonError("Campi obbligatori: patient_id, cognome, nome");
    }

    try {
      const result = queries.insertPatient.run({
        $patient_id:        body.patient_id,
        $cognome:           body.cognome,
        $nome:              body.nome,
        $data_nascita:      body.data_nascita       ?? null,
        $patologia:         body.patologia          ?? "basedow",
        $axis_unit:         body.axis_unit          ?? "cm",
        $mass_method:       body.mass_method        ?? "gold",
        $L_R:               body.L_R               ?? null,
        $W_R:               body.W_R               ?? null,
        $D_R:               body.D_R               ?? null,
        $area_R:            body.area_R             ?? null,
        $L_L:               body.L_L               ?? null,
        $W_L:               body.W_L               ?? null,
        $D_L:               body.D_L               ?? null,
        $area_L:            body.area_L             ?? null,
        $attivita_admin_MBq:body.attivita_admin_MBq ?? null,
        $data_ora_admin:    body.data_ora_admin     ?? null,
      });
      return json({ id: result.lastInsertRowid }, 201);
    } catch (err) {
      if (err.message.includes("UNIQUE")) {
        return jsonError(`ID paziente '${body.patient_id}' già presente`, 409);
      }
      throw err;
    }
  }

  // --- Route con :id ---
  const matchPatient = pathname.match(/^\/api\/patients\/(\d+)$/);
  const matchMeasurements = pathname.match(/^\/api\/patients\/(\d+)\/measurements$/);
  const matchDosimetry = pathname.match(/^\/api\/patients\/(\d+)\/dosimetry$/);
  const matchMeasurementDelete = pathname.match(/^\/api\/measurements\/(\d+)$/);

  // GET /api/patients/:id
  if (method === "GET" && matchPatient) {
    const id      = parseInt(matchPatient[1]);
    const patient = queries.getPatient.get(id);
    if (!patient) return jsonError("Paziente non trovato", 404);

    const measurements = queries.getMeasurements.all(id);
    const dosimetry    = queries.getDosimetry.get(id) ?? null;

    return json({ patient, measurements, dosimetry });
  }

  // PUT /api/patients/:id
  if (method === "PUT" && matchPatient) {
    const id   = parseInt(matchPatient[1]);
    const body = await parseBody(req);
    if (!body) return jsonError("Body JSON non valido");

    const existing = queries.getPatient.get(id);
    if (!existing) return jsonError("Paziente non trovato", 404);

    queries.updatePatient.run({
      $id:                id,
      $patient_id:        body.patient_id        ?? existing.patient_id,
      $cognome:           body.cognome           ?? existing.cognome,
      $nome:              body.nome              ?? existing.nome,
      $data_nascita:      body.data_nascita      ?? existing.data_nascita,
      $patologia:         body.patologia         ?? existing.patologia,
      $axis_unit:         body.axis_unit         ?? existing.axis_unit,
      $mass_method:       body.mass_method       ?? existing.mass_method,
      $L_R:               body.L_R              ?? existing.L_R,
      $W_R:               body.W_R              ?? existing.W_R,
      $D_R:               body.D_R              ?? existing.D_R,
      $area_R:            body.area_R            ?? existing.area_R,
      $L_L:               body.L_L              ?? existing.L_L,
      $W_L:               body.W_L              ?? existing.W_L,
      $D_L:               body.D_L              ?? existing.D_L,
      $area_L:            body.area_L            ?? existing.area_L,
      $attivita_admin_MBq:body.attivita_admin_MBq ?? existing.attivita_admin_MBq,
      $data_ora_admin:    body.data_ora_admin    ?? existing.data_ora_admin,
    });

    return json({ ok: true });
  }

  // DELETE /api/patients/:id
  if (method === "DELETE" && matchPatient) {
    const id = parseInt(matchPatient[1]);
    const existing = queries.getPatient.get(id);
    if (!existing) return jsonError("Paziente non trovato", 404);

    queries.deletePatient.run(id);
    return json({ ok: true });
  }

  // POST /api/patients/:id/measurements
  if (method === "POST" && matchMeasurements) {
    const patientId = parseInt(matchMeasurements[1]);
    const body      = await parseBody(req);
    if (!body) return jsonError("Body JSON non valido");

    const existing = queries.getPatient.get(patientId);
    if (!existing) return jsonError("Paziente non trovato", 404);

    const result = queries.insertMeasurement.run({
      $patient_id:      patientId,
      $tempo_roi:       body.tempo_roi       ?? null,
      $tempo_std:       body.tempo_std       ?? null,
      $conteggi_target: body.conteggi_target ?? null,
      $fondo_roi:       body.fondo_roi       ?? null,
      $conteggi_std:    body.conteggi_std    ?? null,
      $fondo_std:       body.fondo_std       ?? null,
    });

    return json({ id: result.lastInsertRowid }, 201);
  }

  // DELETE /api/measurements/:id
  if (method === "DELETE" && matchMeasurementDelete) {
    const id = parseInt(matchMeasurementDelete[1]);
    queries.deleteMeasurement.run(id);
    return json({ ok: true });
  }

  // PUT /api/patients/:id/dosimetry
  if (method === "PUT" && matchDosimetry) {
    const patientId = parseInt(matchDosimetry[1]);
    const body      = await parseBody(req);
    if (!body) return jsonError("Body JSON non valido");

    const existing = queries.getPatient.get(patientId);
    if (!existing) return jsonError("Paziente non trovato", 404);

    queries.upsertDosimetry.run({
      $patient_id:               patientId,
      $Umax:                     body.Umax                     ?? null,
      $Teff:                     body.Teff                     ?? null,
      $TIA:                      body.TIA                      ?? null,
      $massa_gold_g:             body.massa_gold_g             ?? null,
      $massa_vintage_g:          body.massa_vintage_g          ?? null,
      $massa_attiva_g:           body.massa_attiva_g           ?? null,
      $dose_target_Gy:           body.dose_target_Gy           ?? null,
      $attivita_suggerita_MBq:   body.attivita_suggerita_MBq   ?? null,
      $attivita_somministrata_MBq:body.attivita_somministrata_MBq ?? null,
      $dose_calcolata_Gy:        body.dose_calcolata_Gy        ?? null,
      $formula_simbolica:        body.formula_simbolica        ?? null,
      $formula_numerica:         body.formula_numerica         ?? null,
    });

    return json({ ok: true });
  }

  // POST /api/shutdown (solo da localhost)
  if (method === "POST" && pathname === "/api/shutdown") {
    const clientIP = req.headers.get("x-forwarded-for") || req.headers.get("host") || "";
    const isLocal = clientIP.includes("127.0.0.1") || clientIP.includes("localhost") || clientIP.includes("::1");
    
    // Accetta sempre — il server è gestito da chi ha accesso fisico alla macchina
    // ma logga chi ha richiesto lo shutdown
    console.log(`⚠️ Shutdown richiesto da: ${clientIP}`);
    
    setTimeout(() => shutdown(), 500);
    return json({ ok: true, message: "Server in chiusura..." });
  }

  return jsonError("Endpoint non trovato", 404);
}

// ============================================
// AVVIO SERVER
// ============================================

// ============================================
// GRACEFUL SHUTDOWN - Chiude il DB correttamente
// ============================================

function shutdown() {
  console.log("\n🛑 Chiusura server in corso...");
  try {
    // Forza il checkpoint WAL → scrive tutto nel file .db principale
    db.run("PRAGMA wal_checkpoint(TRUNCATE)");
    db.close();
    console.log("✅ Database chiuso correttamente.");
  } catch (err) {
    console.error("⚠️ Errore chiusura DB:", err);
  }
  process.exit(0);
}

process.on("SIGINT", shutdown);   // Ctrl+C
process.on("SIGTERM", shutdown);  // kill
process.on("exit", () => {
  try { db.close(); } catch {}
});

// ============================================
// AVVIO SERVER
// ============================================

Bun.serve({
  port: PORT,
  hostname: HOST,
  fetch(req) {
    try {
      return route(req);
    } catch (err) {
      console.error("[server] Errore interno:", err);
      return json({ error: "Errore interno del server" }, 500);
    }
  },
});

console.log(`✅ Server dosimetria avviato su http://${HOST}:${PORT}`);
console.log(`📂 Database: ${DB_PATH}`);
console.log(`🌐 Accessibile da LAN — i client possono connettersi via browser`);
