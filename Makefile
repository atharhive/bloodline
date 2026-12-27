BLOOD ?= blood
NODE ?= node
ENGINE := web/wasm/bloodline.wasm

.PHONY: all engine test test-blood test-node e2e budget og studies soak clean

all: engine test

engine:
	$(BLOOD) test
	$(BLOOD) check
	$(BLOOD) lint
	$(BLOOD) build bloodline.wasm.init --target wasm32-unknown-unknown --emit cdylib -o $(ENGINE)
	@sha=$$(sha256sum $(ENGINE) | cut -c1-8); \
	  cp $(ENGINE) web/wasm/bloodline-$$sha.wasm; \
	  (cd web/wasm && sha256sum bloodline.wasm > bloodline.wasm.sha256); \
	  grep -q "bloodline-$$sha.wasm" web/engine.js \
	    || { echo "engine hash changed: update ENGINE_FILE in web/engine.js to wasm/bloodline-$$sha.wasm and tighten CSP/tests"; exit 1; }; \
	  echo "engine built: web/wasm/bloodline-$$sha.wasm"

test: test-blood test-node

test-blood:
	$(BLOOD) test
	$(BLOOD) check
	$(BLOOD) lint

test-node: engine
	$(NODE) tests/wasm_bridge.mjs web/wasm/bloodline.wasm E0UIOSU0ZxJ4BlkDZyRXSCZGAROJNXhFEiM0Z1Y
	$(NODE) tests/beads.mjs
	$(NODE) tests/share_fuzz.mjs
	$(NODE) tests/problems_checks.mjs
	$(NODE) scripts/verify_problem.mjs
	$(NODE) scripts/verify_hall_of_fame.mjs
	$(NODE) scripts/check_budget.mjs

e2e:
	BASE=$${BASE:-http://localhost:8088} $(NODE) tests/e2e.mjs
	BASE=$${BASE:-http://localhost:8088} $(NODE) tests/e2e-extras.mjs

budget:
	$(NODE) scripts/check_budget.mjs

og:
	$(NODE) tests/og.mjs $${BASE:-http://localhost:8088}

studies:
	$(NODE) tests/studies.mjs $${BASE:-http://localhost:8088} docs/evidence/phase4

soak:
	BASE=$${BASE:-http://localhost:8088} $(NODE) tests/soak.mjs

clean:
	rm -f web/wasm/bloodline-*.wasm /tmp/bloodline-cli
