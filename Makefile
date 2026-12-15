.PHONY: build test demo grafico serve assets check clean

build:
	./bin/ara677 --version

test:
	node --test tests/*.test.ts

demo:
	./bin/ara677 demo

grafico:
	./bin/ara677 grafico > assets/grafico.svg

serve:
	./bin/ara677 serve

assets:
	python3 tools/gerar_assets.py

check: test
	./bin/ara677 grafico > /tmp/ara677-grafico-check.svg
	diff assets/grafico.svg /tmp/ara677-grafico-check.svg
	./bin/ara677 demo > /dev/null
	./bin/ara677 simular exemplo/cenario.json > /dev/null

clean:
	rm -rf node_modules dist
