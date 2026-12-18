.PHONY: run run-local backend frontend seed install test test-e2e test-race

run:
	docker compose up --build

run-local:
	python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000

seed:
	python backend/seed.py

frontend:
	npm run dev -- --host 0.0.0.0

install:
	python -m pip install -r backend/requirements.txt
	npm install

test:
	npm run build
	npm run test:e2e

test-e2e:
	npx playwright test

test-race:
	python -m pytest -q tests/test_race.py
