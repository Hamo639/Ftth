# FTTH CAD Intelligence Platform

## Contents

ftth-cad-backend/   the whole backend (engine, API, CLI, tests)
ftth-cad-platform/  only the frontend files we wrote (src/app, src/components, src/lib)

Not included on purpose (keep yours): .venv, samples, output, requirements.txt,
node_modules, package.json, Header.tsx, StepCard.tsx, layout.tsx, globals.css.

## Backend (PowerShell, inside ftth-cad-backend, venv active)

    python -m pip install openpyxl
    python -m pip freeze | Set-Content -Encoding ascii requirements.txt
    python -m pytest -v                          # expected: 49 passed
    python ftth.py excel samples\alasafra.dxf    # -> output\alasafra_field.xlsx
    uvicorn app:app --reload                     # API on http://localhost:8000

## Frontend (inside ftth-cad-platform)

    npm run dev                                  # http://localhost:3000
