.PHONY: setup test eval eval-answers typecheck demo dev docker

setup:
	npm ci
	@test -f .env.local || cp .env.example .env.local
	@echo "Edit .env.local before make dev. make test, make eval, and make demo do not need keys."

test:
	npm test

typecheck:
	npm run typecheck

eval:
	npm run eval -- --check evals/retrieval/results.json

eval-answers:
	npm run eval:answers

demo:
	npm run demo -- "$(Q)"

dev:
	npm run dev

docker:
	docker compose up --build
