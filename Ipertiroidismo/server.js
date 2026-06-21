/**
 * SERVER - DOSIMETRIA 131I (multi-utente su DB condiviso in rete)
 *
 * Stack: Bun.js + SQLite (bun:sqlite)
 * Avvio: bun run server.js
 *
 * Ogni PC lancia il proprio server Bun. Tutti puntano allo stesso DB
 * su cartella di rete condivisa. La sincronizzazione avviene tramite:
 *   - journal_mode = DELETE (WAL non funziona su SMB/CIFS)
 *   - File di notifica (dosimetria.db-notify) scritto ad ogni mutazione
 *   - SSE + fs.watch + polling per propagare modifiche cross-server
 *
 * Route API:
 *   GET    /api/events                            → SSE stream (real-time)
 *   GET    /api/patients                          → lista pazienti
 *   POST   /api/patients                          → crea nuovo paziente
 *   GET    /api/patients/:id                      → dettaglio paziente
 *   PUT    /api/patients/:id                      → aggiorna dati paziente
 *   DELETE /api/patients/:id                      → elimina paziente
 *   POST   /api/patients/:id/measurements         → aggiunge una misura
 *   PUT    /api/patients/:id/measurements          → sincronizza tutte le misure
 *   DELETE /api/measurements/:id                  → elimina singola misura
 *   PUT    /api/patients/:id/dosimetry            → salva risultati dosimetrici
 *   POST   /api/shutdown                          → chiude il server
 */

import { Database } from "bun:sqlite";
import { join, extname } from "path";
import { existsSync, watch, writeFileSync, readFileSync } from "fs";

// ============================================
// CONFIGURAZIONE
// ============================================

const PORT       = parseInt(process.env.PORT ?? "3000");
const BASE       = process.cwd();
const STATIC     = join(BASE, "public");
const DB_PATH    = process.env.DB_PATH ?? join(BASE, "dosimetria.db");
const NOTIFY_PATH = DB_PATH + "-notify"; // contatore cross-server

console.log("BASE:", BASE);
console.log("PUBLIC:", STATIC);
console.log("DB:", DB_PATH);

// ============================================
// DATABASE
// ============================================

let db = openDB();

function openDB() {
  const conn = new Database(DB_PATH, { create: true });
  conn.run("PRAGMA foreign_keys = ON");
  conn.run("PRAGMA journal_mode = DELETE"); // WAL non funziona su share SMB/CIFS
  conn.run("PRAGMA busy_timeout = 5000");   // attende fino a 5s se DB è locked
  conn.run("PRAGMA synchronous  = FULL");   // sicurezza massima su rete
  conn.run("PRAGMA cache_size   = 0");      // minimizza page cache
  return conn;
}

/** Chiude e riapre la connessione — forza SQLite a rileggere dal disco */
function reopenDB() {
  try { db.close(); } catch {}
  db = openDB();
}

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
db.run(`CREATE INDEX IF NOT EXISTS idx_measurements_patient ON measurements(patient_id)`);

// Elimina copie identiche lasciate dalle versioni che reinserivano tutte
// le misure a ogni salvataggio. Le acquisizioni differenti restano intatte.
const duplicateCleanup = db.run(`
  DELETE FROM measurements AS current
  WHERE EXISTS (
    SELECT 1
    FROM measurements AS previous
    WHERE previous.patient_id = current.patient_id
      AND previous.id < current.id
      AND previous.tempo_roi IS current.tempo_roi
      AND previous.tempo_std IS current.tempo_std
      AND previous.conteggi_target IS current.conteggi_target
      AND previous.fondo_roi IS current.fondo_roi
      AND previous.conteggi_std IS current.conteggi_std
      AND previous.fondo_std IS current.fondo_std
  )
`);
if (duplicateCleanup.changes > 0) {
  console.log(`[database] Rimosse ${duplicateCleanup.changes} misure duplicate identiche`);
}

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

  const testPatientId = db.prepare(
    `SELECT id FROM patients WHERE patient_id = 'TEST-001'`
  ).get().id;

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
// MIME TYPES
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

// ============================================
// SSE — aggiornamenti real-time per multiutenza
// ============================================

const _enc = new TextEncoder();
let dataVersion = 0;
const sseClients = new Set();

function notifyClients() {
  dataVersion++;
  _notifyVersion = dataVersion; // aggiorna versione locale per evitare auto-rilevamento
  const payload = _enc.encode(`data: ${dataVersion}\n\n`);
  for (const client of sseClients) {
    try { client.ctrl.enqueue(payload); }
    catch { _cleanupSSE(client); }
  }
  // Scrive il contatore sul file condiviso → gli altri server lo vedono
  try { writeFileSync(NOTIFY_PATH, String(dataVersion)); } catch (e) {
    console.error("[notify] Errore scrittura file notify:", e.message);
  }
}

function _cleanupSSE(client) {
  if (!client) return;
  clearInterval(client.timer);
  sseClients.delete(client);
}

function handleSSE() {
  let client;
  const stream = new ReadableStream({
    start(ctrl) {
      client = { ctrl, timer: null };
      sseClients.add(client);
      console.log(`[SSE] Client connesso (totale: ${sseClients.size})`);
      ctrl.enqueue(_enc.encode(`:ok\n\ndata: ${dataVersion}\n\n`));
      // Heartbeat ogni 5s: mantiene vivo lo stream
      client.timer = setInterval(() => {
        try   { ctrl.enqueue(_enc.encode(`: heartbeat\n\n`)); }
        catch { _cleanupSSE(client); }
      }, 5_000);
    },
    cancel() {
      console.log(`[SSE] Client disconnesso (rimasti: ${sseClients.size - 1})`);
      _cleanupSSE(client);
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type":       "text/event-stream",
      "Cache-Control":      "no-cache",
      "Connection":         "keep-alive",
      "X-Accel-Buffering":  "no",
      "Access-Control-Allow-Origin": "*"
    }
  });
}

// ============================================
// NOTIFICA CROSS-SERVER
// Ogni server guarda dosimetria.db-notify.
// Quando un altro processo lo aggiorna, notifichiamo i nostri client.
// Doppio meccanismo: fs.watch (veloce) + polling ogni 10s (garantito su SMB).
// ============================================

var _notifyVersion = 0;

function _readNotifyFile() {
  try {
    const v = parseInt(readFileSync(NOTIFY_PATH, "utf8"), 10);
    return isNaN(v) ? 0 : v;
  } catch { return 0; }
}

function _checkNotifyFile() {
  const v = _readNotifyFile();
  if (v !== _notifyVersion) {
    console.log(`[cross-notify] Rilevato aggiornamento: ${_notifyVersion} → ${v}`);
    _notifyVersion = v;
    dataVersion = v;

    // Riapre il DB per invalidare la cache SQLite e leggere dati freschi
    try { reopenDB(); } catch (e) {
      console.error("[cross-notify] Errore reopenDB:", e.message);
    }

    // Notifica tutti i client SSE connessi
    console.log(`[cross-notify] Invio SSE a ${sseClients.size} client...`);
    const payload = _enc.encode(`data: ${dataVersion}\n\n`);
    for (const client of sseClients) {
      try { client.ctrl.enqueue(payload); }
      catch { _cleanupSSE(client); }
    }
  }
}

function setupCrossNotify() {
  _notifyVersion = _readNotifyFile();

  let fileWatcher = null;

  function attachFileWatcher() {
    if (fileWatcher) return;
    if (!existsSync(NOTIFY_PATH)) return;
    try {
      let debounce = null;
      fileWatcher = watch(NOTIFY_PATH, () => {
        clearTimeout(debounce);
        debounce = setTimeout(_checkNotifyFile, 80);
      });
      fileWatcher.on("error", () => { fileWatcher = null; });
    } catch {}
  }

  // Osserva la directory base (cattura creazione del file notify)
  try {
    let debounce = null;
    watch(BASE, () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        attachFileWatcher();
        _checkNotifyFile();
      }, 80);
    });
  } catch {}

  attachFileWatcher();

  // Fallback: polling ogni 2s — funziona anche quando fs.watch non scatta su SMB
  setInterval(_checkNotifyFile, 2_000);
}

// ============================================
// UTILITY
// ============================================

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Cache-Control": "no-store",
    },
  });
}

function jsonError(message, status = 400) {
  return json({ error: message }, status);
}

async function parseBody(req) {
  try { return await req.json(); }
  catch { return null; }
}

function serveStatic(pathname) {
  if (pathname === "/" || pathname === "") pathname = "/index.html";
  const filePath = join(STATIC, pathname);
  if (!existsSync(filePath)) return null;
  const ext  = extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || "application/octet-stream";
  return new Response(Bun.file(filePath), {
    headers: {
      "Content-Type": mime,
      "Cache-Control": "no-cache",
    },
  });
}

// ============================================
// ROUTER
// ============================================

function route(req) {
  const url      = new URL(req.url);
  const method   = req.method.toUpperCase();
  const pathname = url.pathname;

  // CORS preflight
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

  // SSE endpoint (non conta come attività)
  if (pathname === "/api/events") return handleSSE();

  // API
  if (pathname.startsWith("/api/")) return handleApi(method, pathname, req);

  // File statici
  const staticRes = serveStatic(pathname);
  if (staticRes) return staticRes;

  return new Response("Not Found", { status: 404 });
}

// ============================================
// HANDLER API
// Wrapper: esegue la logica, poi notifica i client SSE su ogni mutazione
// ============================================

async function handleApi(method, pathname, req) {
  const res = await handleApiInner(method, pathname, req);
  if (method !== "GET" && res.status >= 200 && res.status < 300) notifyClients();
  return res;
}

async function handleApiInner(method, pathname, req) {

  // GET /api/patients
  if (method === "GET" && pathname === "/api/patients") {
    const patients = db.query(`
      SELECT p.*, COUNT(m.id) AS num_misure, d.Umax
      FROM patients p
      LEFT JOIN measurements m ON m.patient_id = p.id
      LEFT JOIN dosimetry_results d ON d.patient_id = p.id
      GROUP BY p.id
      ORDER BY p.updated_at DESC
    `).all();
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
      const result = db.run(`
        INSERT INTO patients
          (patient_id, cognome, nome, data_nascita,
           patologia, axis_unit, mass_method,
           L_R, W_R, D_R, area_R, L_L, W_L, D_L, area_L,
           attivita_admin_MBq, data_ora_admin)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `, [
        body.patient_id, body.cognome, body.nome, body.data_nascita ?? null,
        body.patologia ?? "basedow", body.axis_unit ?? "cm", body.mass_method ?? "gold",
        body.L_R ?? null, body.W_R ?? null, body.D_R ?? null, body.area_R ?? null,
        body.L_L ?? null, body.W_L ?? null, body.D_L ?? null, body.area_L ?? null,
        body.attivita_admin_MBq ?? null, body.data_ora_admin ?? null,
      ]);
      return json({ id: Number(result.lastInsertRowid) }, 201);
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
    const id = parseInt(matchPatient[1]);
    const patient = db.query("SELECT * FROM patients WHERE id = ?").get(id);
    if (!patient) return jsonError("Paziente non trovato", 404);
    const measurements = db.query(
      "SELECT * FROM measurements WHERE patient_id = ? ORDER BY created_at ASC"
    ).all(id);
    const dosimetry = db.query(
      "SELECT * FROM dosimetry_results WHERE patient_id = ?"
    ).get(id) ?? null;
    return json({ patient, measurements, dosimetry });
  }

  // PUT /api/patients/:id
  if (method === "PUT" && matchPatient) {
    const id   = parseInt(matchPatient[1]);
    const body = await parseBody(req);
    if (!body) return jsonError("Body JSON non valido");
    const existing = db.query("SELECT * FROM patients WHERE id = ?").get(id);
    if (!existing) return jsonError("Paziente non trovato", 404);

    db.run(`
      UPDATE patients SET
        patient_id=?, cognome=?, nome=?, data_nascita=?,
        patologia=?, axis_unit=?, mass_method=?,
        L_R=?, W_R=?, D_R=?, area_R=?,
        L_L=?, W_L=?, D_L=?, area_L=?,
        attivita_admin_MBq=?, data_ora_admin=?
      WHERE id=?
    `, [
      body.patient_id ?? existing.patient_id,
      body.cognome ?? existing.cognome,
      body.nome ?? existing.nome,
      body.data_nascita ?? existing.data_nascita,
      body.patologia ?? existing.patologia,
      body.axis_unit ?? existing.axis_unit,
      body.mass_method ?? existing.mass_method,
      body.L_R ?? existing.L_R, body.W_R ?? existing.W_R,
      body.D_R ?? existing.D_R, body.area_R ?? existing.area_R,
      body.L_L ?? existing.L_L, body.W_L ?? existing.W_L,
      body.D_L ?? existing.D_L, body.area_L ?? existing.area_L,
      body.attivita_admin_MBq ?? existing.attivita_admin_MBq,
      body.data_ora_admin ?? existing.data_ora_admin,
      id,
    ]);
    return json({ ok: true });
  }

  // DELETE /api/patients/:id
  if (method === "DELETE" && matchPatient) {
    const id = parseInt(matchPatient[1]);
    const existing = db.query("SELECT * FROM patients WHERE id = ?").get(id);
    if (!existing) return jsonError("Paziente non trovato", 404);
    db.run("DELETE FROM patients WHERE id = ?", [id]);
    return json({ ok: true });
  }

  // POST /api/patients/:id/measurements
  if (method === "POST" && matchMeasurements) {
    const patientId = parseInt(matchMeasurements[1]);
    const body = await parseBody(req);
    if (!body) return jsonError("Body JSON non valido");
    const existing = db.query("SELECT * FROM patients WHERE id = ?").get(patientId);
    if (!existing) return jsonError("Paziente non trovato", 404);

    const result = db.run(`
      INSERT INTO measurements
        (patient_id, tempo_roi, tempo_std, conteggi_target, fondo_roi, conteggi_std, fondo_std)
      VALUES (?,?,?,?,?,?,?)
    `, [
      patientId,
      body.tempo_roi ?? null, body.tempo_std ?? null,
      body.conteggi_target ?? null, body.fondo_roi ?? null,
      body.conteggi_std ?? null, body.fondo_std ?? null,
    ]);
    return json({ id: Number(result.lastInsertRowid) }, 201);
  }

  // PUT /api/patients/:id/measurements
  if (method === "PUT" && matchMeasurements) {
    const patientId = parseInt(matchMeasurements[1]);
    const body = await parseBody(req);
    const measurements = Array.isArray(body) ? body : body?.measurements;
    if (!Array.isArray(measurements)) return jsonError("Elenco misure non valido");

    const existing = db.query("SELECT * FROM patients WHERE id = ?").get(patientId);
    if (!existing) return jsonError("Paziente non trovato", 404);

    const validMeasurements = measurements.filter(
      m => m && m.tempo_roi && m.conteggi_target != null
    );
    const syncMeasurements = db.transaction(() => {
      db.run("DELETE FROM measurements WHERE patient_id = ?", [patientId]);
      for (const measurement of validMeasurements) {
        db.run(`
          INSERT INTO measurements
            (patient_id, tempo_roi, tempo_std, conteggi_target, fondo_roi, conteggi_std, fondo_std)
          VALUES (?,?,?,?,?,?,?)
        `, [
          patientId,
          measurement.tempo_roi ?? null, measurement.tempo_std ?? null,
          measurement.conteggi_target ?? null, measurement.fondo_roi ?? null,
          measurement.conteggi_std ?? null, measurement.fondo_std ?? null,
        ]);
      }
    });
    syncMeasurements();
    return json({ ok: true, count: validMeasurements.length });
  }

  // DELETE /api/measurements/:id
  if (method === "DELETE" && matchMeasurementDelete) {
    const id = parseInt(matchMeasurementDelete[1]);
    db.run("DELETE FROM measurements WHERE id = ?", [id]);
    return json({ ok: true });
  }

  // PUT /api/patients/:id/dosimetry
  if (method === "PUT" && matchDosimetry) {
    const patientId = parseInt(matchDosimetry[1]);
    const body = await parseBody(req);
    if (!body) return jsonError("Body JSON non valido");
    const existing = db.query("SELECT * FROM patients WHERE id = ?").get(patientId);
    if (!existing) return jsonError("Paziente non trovato", 404);

    db.run(`
      INSERT INTO dosimetry_results
        (patient_id, Umax, Teff, TIA,
         massa_gold_g, massa_vintage_g, massa_attiva_g,
         dose_target_Gy, attivita_suggerita_MBq,
         attivita_somministrata_MBq, dose_calcolata_Gy,
         formula_simbolica, formula_numerica)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(patient_id) DO UPDATE SET
        Umax=excluded.Umax, Teff=excluded.Teff, TIA=excluded.TIA,
        massa_gold_g=excluded.massa_gold_g,
        massa_vintage_g=excluded.massa_vintage_g,
        massa_attiva_g=excluded.massa_attiva_g,
        dose_target_Gy=excluded.dose_target_Gy,
        attivita_suggerita_MBq=excluded.attivita_suggerita_MBq,
        attivita_somministrata_MBq=excluded.attivita_somministrata_MBq,
        dose_calcolata_Gy=excluded.dose_calcolata_Gy,
        formula_simbolica=excluded.formula_simbolica,
        formula_numerica=excluded.formula_numerica,
        updated_at=datetime('now')
    `, [
      patientId,
      body.Umax ?? null, body.Teff ?? null, body.TIA ?? null,
      body.massa_gold_g ?? null, body.massa_vintage_g ?? null,
      body.massa_attiva_g ?? null, body.dose_target_Gy ?? null,
      body.attivita_suggerita_MBq ?? null,
      body.attivita_somministrata_MBq ?? null,
      body.dose_calcolata_Gy ?? null,
      body.formula_simbolica ?? null, body.formula_numerica ?? null,
    ]);
    return json({ ok: true });
  }

  // GET /api/reference-capsule?date=YYYY-MM-DD
  // Cerca dati capsula di riferimento (STD) già inseriti per una data specifica
  const matchRefCapsule = pathname === "/api/reference-capsule";
  if (method === "GET" && matchRefCapsule) {
    const url = new URL(req.url);
    const date = url.searchParams.get("date");
    if (!date) return jsonError("Parametro 'date' obbligatorio");

    // Cerca tutte le misure che hanno tempo_std nella data specificata
    const rows = db.query(`
      SELECT tempo_std, conteggi_std, fondo_std
      FROM measurements
      WHERE tempo_std LIKE ? AND conteggi_std IS NOT NULL
      ORDER BY tempo_std DESC
      LIMIT 1
    `).all(date + "%");

    if (rows.length > 0) {
      return json({ found: true, capsule: rows[0] });
    }
    return json({ found: false });
  }

  // POST /api/propagate-capsule
  // Propaga i dati della capsula di riferimento a tutte le misure dello stesso giorno
  if (method === "POST" && pathname === "/api/propagate-capsule") {
    const body = await parseBody(req);
    if (!body) return jsonError("Body JSON non valido");
    const { date, tempo_std, conteggi_std, fondo_std } = body;
    if (!date || conteggi_std == null) {
      return jsonError("Campi obbligatori: date, conteggi_std");
    }

    // Aggiorna tutte le misure di tutti i pazienti che hanno tempo_roi nella stessa data
    // ma che NON hanno ancora conteggi_std compilati (o hanno valori diversi)
    const result = db.run(`
      UPDATE measurements
      SET tempo_std = ?,
          conteggi_std = ?,
          fondo_std = ?
      WHERE substr(tempo_roi, 1, 10) = ?
        AND (conteggi_std IS NULL OR conteggi_std != ?
             OR fondo_std IS NULL OR fondo_std != ?)
    `, [
      tempo_std ?? null,
      conteggi_std,
      fondo_std ?? null,
      date,
      conteggi_std,
      fondo_std ?? 0,
    ]);

    if (result.changes > 0) {
      notifyClients();
    }
    return json({ ok: true, updated: result.changes });
  }

  // POST /api/shutdown
  if (method === "POST" && pathname === "/api/shutdown") {
    console.log(`⚠️ Shutdown richiesto`);
    setTimeout(() => shutdown(), 500);
    return json({ ok: true, message: "Server in chiusura..." });
  }

  return jsonError("Endpoint non trovato", 404);
}

// ============================================
// GRACEFUL SHUTDOWN
// ============================================

function shutdown() {
  console.log("\n🛑 Chiusura server in corso...");
  try {
    db.close();
    console.log("✅ Database chiuso correttamente.");
  } catch (err) {
    console.error("⚠️ Errore chiusura DB:", err);
  }
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
process.on("exit", () => { try { db.close(); } catch {} });

// ============================================
// AVVIO SERVER
// ============================================

Bun.serve({
  port: PORT,
  hostname: "localhost",
  fetch(req) {
    try {
      return route(req);
    } catch (err) {
      console.error("[server] Errore interno:", err);
      return json({ error: "Errore interno del server" }, 500);
    }
  },
});

// Attiva sincronizzazione cross-server
// Prima verifica che il file notify sia scrivibile/leggibile (test non distruttivo)
try {
  const originalVal = _readNotifyFile();
  const testVal = originalVal + 99999;
  writeFileSync(NOTIFY_PATH, String(testVal));
  const readBack = parseInt(readFileSync(NOTIFY_PATH, "utf8"), 10);
  // Ripristina il valore originale
  writeFileSync(NOTIFY_PATH, String(originalVal));
  if (readBack === testVal) {
    console.log("✅ File notify OK — scrittura/lettura verificata");
  } else {
    console.warn("⚠️ File notify: scrittura OK ma lettura diversa!");
  }
} catch (e) {
  console.error("❌ ERRORE file notify — la sincronizzazione multi-server NON funzionerà:", e.message);
  console.error("   Verificare che il path sia su cartella di rete condivisa accessibile da tutti i PC");
}

setupCrossNotify();

console.log(`✅ Server dosimetria avviato su http://localhost:${PORT}`);
console.log(`📂 Database: ${DB_PATH}`);
console.log(`📡 File notify: ${NOTIFY_PATH}`);
console.log(`🔄 Sincronizzazione multi-server attiva (polling ogni 2s)`);
