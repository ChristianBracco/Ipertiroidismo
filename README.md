# 🌌 DOSIMETRIA ¹³¹I – IPERTIROIDISMO
## ⚛️ Personalized Nuclear Dosimetry Platform for Hyperthyroidism

> *"In a galaxy not so far away, precision medicine became reality."*

![version](https://img.shields.io/badge/version-1.0-blue)
![bun](https://img.shields.io/badge/runtime-Bun.js-orange)
![sqlite](https://img.shields.io/badge/database-SQLite-lightgrey)
![physics](https://img.shields.io/badge/physics-Medical%20Physics-8b5cf6)
![nuclear](https://img.shields.io/badge/nuclear-I131-green)

---

# 🌠 OVERVIEW

DOSIMETRIA 131I – IPERTIROIDISMO is a complete web-based platform for:

- 📈 Thyroid uptake acquisition
- 🧮 Personalized dosimetry
- ☢️ Radioiodine therapy planning
- 🧬 Hyperthyroidism treatment optimization
- 📄 Radioprotection report generation
- 🏥 Clinical archive management

---

# 🚀 TECHNOLOGY STACK

| Component | Technology |
|---|---|
| Backend | Bun.js |
| Database | SQLite |
| Frontend | Vanilla HTML/CSS/JS |
| Charts | Chart.js |
| Architecture | Lightweight standalone |

---

# 🌌 MAIN FEATURES

## ☢️ Personalized Dosimetry

- Mono-exponential uptake fitting
- Effective half-life calculation
- Time-integrated activity estimation
- Personalized administered activity
- Absorbed dose estimation

---

## 🧠 Dual Thyroid Mass Models

### 🟦 Gold Standard (3D Ellipsoid)

```math
V = 0.529 × L × W × D
```

### 🟨 Vintage Empirical Method

```math
m = L × Area × 0.321 / 1000
```

---

# 🛰️ CLINICAL WORKFLOW

## 1️⃣ Create Patient

Insert:
- patient ID
- demographics
- pathology type
- thyroid dimensions

## 2️⃣ Acquire Uptake Measurements

For each acquisition:
- ROI counts
- background counts
- standard counts
- acquisition times

## 3️⃣ Automatic Fitting

The platform automatically computes:

- Umax
- Teff
- TIA
- Suggested activity
- Delivered dose

## 4️⃣ Generate Reports

- Dosimetric summary
- Physics formulas
- Radioprotection instructions
- Printable A4 reports

---

# 🌗 LIGHT / DARK SIDE

The application supports:
- ☀️ Light mode
- 🌑 Dark mode

---

# ⚡ PERFORMANCE

Designed for:
- local execution
- zero external dependencies
- standalone hospital deployment

---

# 🛠️ INSTALLATION

## Install Bun

https://bun.sh

## Run server

```bash
bun run server.js
```

## Open browser

```text
http://localhost:3000
```

---

# 🗃️ DATABASE

SQLite database:

```text
dosimetria.db
```

Tables:

| Table | Purpose |
|---|---|
| patients | Patient demographics |
| measurements | Uptake acquisitions |
| dosimetry_results | Final dosimetric calculations |

---

# 🌌 PROJECT STRUCTURE

```text
/public
 ├── index.html
 ├── style.css
 ├── script.js
 ├── api-client.js
 ├── Radioprotezione.html
 ├── patients-modal.js

server.js
schema.sql
dosimetria.db
```

---

# ☢️ RADIOPROTECTION

The platform automatically generates:
- patient-specific restriction periods
- printable radiation safety instructions
- home precaution reports

---

# 🧮 IMPLEMENTED PHYSICS

## Effective decay

```math
λeff = λbio + λfis
```

## Time Integrated Activity

```math
TIA = ∫ A(t)dt
```

## Absorbed Dose

```math
D = Ã·S/m
```

---

# 🌠 FINAL WORDS

> *"The Force flows through every decay curve."*

> *"Precision dosimetry is the path to balance."*

## ⚛️ May the uptake be with you.
