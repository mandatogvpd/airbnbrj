# Airbnb e o estoque habitacional do Rio de Janeiro em Números

## Objetivo
Painel de inteligência territorial que compara os anúncios do Airbnb com o estoque de domicílios de cada um dos 165 bairros do Rio: mapa interativo, grandes números, comparador de bairros, rankings, dispersão e metodologia.

## Responsável
Gabinete do vereador Pedro Duarte (equipe de dados).

## Tipo
Site/página + análise de dados.

## Como usar
- Abrir o site publicado (ver **Publicação**).
- Para testar localmente: `cd web && python3 -m http.server 8000` e abrir `http://localhost:8000`.

## Dados e acessos
Todas as bases são públicas:
- **Inside Airbnb**, Rio de Janeiro, `listings.csv` de set/2026 (insideairbnb.com).
- **Censo IBGE 2022/2010**, população e domicílios por bairro (Data.Rio).
- **IPTU**, "Imóveis tributados como residencial por logradouro", exercício 2026 (SMFP / Data.Rio).
- **Limites de bairros** do IPP (164 polígonos) + Barra Olímpica (bairro 165).

As bases brutas **não** ficam no repositório (pasta `data/`, ignorada pelo Git). O arquivo do Inside Airbnb traz nomes de anfitriões e não deve ser commitado. O site publica só agregados por bairro e a posição aproximada de cada anúncio (já anonimizada pelo Inside Airbnb), sem nomes.

### Atualizar ou incluir um mês
```bash
pip install duckdb pandas shapely pyproj pyshp topojson
# colocar as bases em data/raw/ (censo, iptu, geo e listings/listings_AAAA-MM.csv)
python pipeline/build.py --principal 2026-09
```
Cada arquivo `listings_AAAA-MM.csv` vira um período no seletor do painel e gera `web/data/pontos_AAAA-MM.json`.

## Publicação
- Cloudflare Pages, pelo fluxo `.github/workflows/publicar.yml` (configurado em `publicar.json`).
- Build: nenhum (HTML, CSS e JS prontos). Pasta publicada: `web/`.
- Link público: https://airbnbrj.pages.dev (confirmar no log do fluxo, aba Actions).

## Estrutura
```
.
├── README.md
├── CLAUDE.md
├── publicar.json        # liga a publicação na Cloudflare Pages
├── pipeline/build.py    # ETL: bases brutas -> DuckDB -> web/data
├── web/                 # o site
│   ├── index.html
│   ├── ui-kit.js        # componentes de interface (React Bits / Animate UI portados)
│   └── data/            # JSON agregados gerados pelo pipeline
└── docs/
```

## Histórico de decisões
- 2026-11-30: painel publicado como site; exportação de CSV passa a usar o download do navegador fora do claude.ai.
- Anúncios de unidade inteira não são tratados como imóveis retirados do mercado; as proporções são descritivas, não causais (ver Metodologia no site).
