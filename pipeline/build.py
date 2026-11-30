"""
Pipeline — Airbnb e o estoque habitacional do Rio de Janeiro em Números

Carrega as bases brutas num banco DuckDB (data/airbnb_rio.duckdb), padroniza o
identificador de bairro (codbairro, 3 dígitos, malha IPP compatível com o Censo
2022), atribui cada anúncio a um bairro por geometria (ponto-em-polígono) e
exporta agregados prontos para a interface web (web/data/).

Uso:
    python pipeline/build.py                       # processa todos os meses em data/raw/listings/
    python pipeline/build.py --principal 2026-09   # define o período exibido por padrão

Para incorporar um novo mês do Inside Airbnb, basta salvar o arquivo como
data/raw/listings/listings_AAAA-MM.csv e rodar o pipeline de novo: cada mês vira
um período na tabela `listings` e um arquivo de pontos próprio, sem alterar o
período principal.
"""
import argparse, glob, json, os, re, sys
from datetime import date

import duckdb, numpy as np, pandas as pd, pyproj, shapefile, shapely, topojson
from shapely.geometry import MultiPolygon, mapping, shape
from shapely.ops import transform

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw")
OUT = os.path.join(ROOT, "web", "data")
DB = os.path.join(ROOT, "data", "airbnb_rio.duckdb")

TO_UTM = pyproj.Transformer.from_crs(4326, 31983, always_xy=True).transform
TO_WGS = pyproj.Transformer.from_crs(31983, 4326, always_xy=True).transform

AP_NOMES = {1: "AP1 · Centro", 2: "AP2 · Zona Sul e Tijuca", 3: "AP3 · Zona Norte",
            4: "AP4 · Barra e Jacarepaguá", 5: "AP5 · Zona Oeste"}
ROOM = {"Entire home/apt": 0, "Private room": 1, "Shared room": 2, "Hotel room": 3}
IPTU_DOMICILIO = ("CASA", "APARTAMENTO")  # tipologias contadas como unidade domiciliar
NEAREST_MAX_M = 300  # anúncios fora de qualquer polígono (mar, borda) até 300 m


# ---------------------------------------------------------------- geometria
def build_geometry(censo):
    """165 bairros: malha IPP (164 polígonos, mesma do Censo) + Barra Olímpica
    recortada de Jacarepaguá, Camorim e Barra da Tijuca."""
    r = shapefile.Reader(os.path.join(RAW, "geo", "Limite_de_Bairros.shp"))
    geoms = {sr.record["codbairro"]: shape(sr.shape.__geo_interface__).buffer(0)
             for sr in r.shapeRecords()}
    bo = json.load(open(os.path.join(RAW, "geo", "barra_olimpica_ipp.geojson")))["features"][0]
    bo = transform(TO_UTM, shape(bo["geometry"])).buffer(0)
    parents = ["115", "129", "128"]
    bo = bo.intersection(shapely.union_all([geoms[p] for p in parents]))
    geoms["165"] = bo
    for p in parents:
        g = geoms[p].difference(bo.buffer(0.5))
        parts = [q for q in getattr(g, "geoms", [g]) if q.area > 20000]
        geoms[p] = MultiPolygon(parts) if len(parts) > 1 else parts[0]
    check = []
    for cod, g in geoms.items():
        ref = float(censo.loc[censo.codbairro == cod, "Shape_Area"].iloc[0])
        check.append({"codbairro": cod, "area_geom_m2": g.area, "area_censo_m2": ref,
                      "dif_pct": (g.area / ref - 1) * 100})
    return geoms, pd.DataFrame(check)


def assign_listings(df, geoms):
    cods = list(geoms)
    polys = [geoms[c] for c in cods]
    tree = shapely.STRtree(polys)
    x, y = TO_UTM(df.longitude.values, df.latitude.values)
    pts = shapely.points(x, y)
    idx_pt, idx_poly = tree.query(pts, predicate="within")
    out = np.full(len(df), -1)
    out[idx_pt] = idx_poly
    metodo = np.where(out >= 0, "dentro", "")
    miss = np.where(out < 0)[0]
    if len(miss):
        near_pt, near_poly = tree.query_nearest(pts[miss], max_distance=NEAREST_MAX_M, return_distance=False)
        out[miss[near_pt]] = near_poly
        metodo[miss[near_pt]] = "proximo_300m"
    metodo[out < 0] = "fora"
    cod = np.array([cods[i] if i >= 0 else None for i in out], dtype=object)
    return cod, metodo


# ---------------------------------------------------------------- perfil
def profile(df, name, key=None):
    p = {"base": name, "linhas": int(len(df)), "colunas": []}
    for c in df.columns:
        s = df[c]
        p["colunas"].append({"nome": c, "tipo": str(s.dtype), "ausentes": int(s.isna().sum()),
                             "distintos": int(s.nunique(dropna=True))})
    if key:
        p["chave"] = key
        p["duplicados_chave"] = int(df.duplicated(key).sum())
    return p


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--principal", default="2026-09")
    args = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)

    censo = pd.read_csv(os.path.join(RAW, "censo_2022_2010_bairros.csv"), dtype={"codbairro": str})
    iptu = pd.read_csv(os.path.join(RAW, "iptu_residencial_logradouro_2026.csv"), dtype=str, encoding="utf-8-sig")
    for c in ["nome", "regiao_adm", "tipologia", "rp", "nome_completo"]:
        iptu[c] = iptu[c].str.strip()
    iptu["tot_imoveis"] = iptu.tot_imoveis.astype(int)
    iptu["areaconst_res"] = pd.to_numeric(iptu.areaconst_res, errors="coerce")
    iptu["cb_imovel"] = iptu.cb_imovel.str.zfill(3)

    quality = [profile(censo, "Censo 2022/2010 por bairro (Data.Rio)", ["codbairro"]),
               profile(iptu, "IPTU residencial por logradouro (exercício 2026)", ["cl", "cb_imovel", "tipologia"])]

    geoms, area_check = build_geometry(censo)

    # ---------------------------------------------------- listings (todos os meses)
    files = sorted(glob.glob(os.path.join(RAW, "listings", "listings_*.csv")))
    frames, periodos = [], []
    for f in files:
        per = re.search(r"listings_(\d{4}-\d{2})\.csv", f).group(1)
        df = pd.read_csv(f)
        quality.append(profile(df, f"Inside Airbnb listings {per}", ["id"]))
        df = df.drop_duplicates("id")
        df["periodo"] = per
        df["codbairro"], df["metodo_geo"] = assign_listings(df, geoms)
        frames.append(df)
        periodos.append({"id": per, "arquivo_pontos": f"pontos_{per}.json",
                         "ultima_review": str(df.last_review.max())})
    listings = pd.concat(frames, ignore_index=True)

    # ---------------------------------------------------- banco DuckDB
    if os.path.exists(DB):
        os.remove(DB)
    con = duckdb.connect(DB)
    con.register("censo_df", censo)
    con.register("iptu_df", iptu)
    con.register("list_df", listings[["periodo", "id", "host_id", "room_type", "price", "availability_365",
                                      "number_of_reviews_ltm", "neighbourhood", "latitude", "longitude",
                                      "codbairro", "metodo_geo"]])
    con.execute("""
      CREATE TABLE dim_bairro AS
        SELECT codbairro, nome, regiao_adm, codra, area_plane AS ap, Shape_Area AS area_m2 FROM censo_df;
      CREATE TABLE censo AS SELECT * FROM censo_df;
      CREATE TABLE iptu_logradouro AS SELECT * FROM iptu_df;
      CREATE TABLE listings AS SELECT * FROM list_df;
      CREATE UNIQUE INDEX ix_bairro ON dim_bairro(codbairro);
      CREATE INDEX ix_list ON listings(periodo, codbairro, room_type);
      CREATE INDEX ix_iptu ON iptu_logradouro(cb_imovel, tipologia);
    """)
    con.execute(f"""
      CREATE VIEW iptu_bairro AS
        SELECT cb_imovel AS codbairro,
               SUM(tot_imoveis) FILTER (WHERE tipologia IN {IPTU_DOMICILIO}) AS iptu_dom,
               SUM(tot_imoveis) FILTER (WHERE tipologia = 'CASA') AS iptu_casa,
               SUM(tot_imoveis) FILTER (WHERE tipologia = 'APARTAMENTO') AS iptu_apto,
               SUM(tot_imoveis) AS iptu_res_total,
               COUNT(*) AS iptu_logradouros
        FROM iptu_logradouro GROUP BY 1;
      CREATE VIEW anuncios_bairro AS
        SELECT periodo, codbairro,
               COUNT(*) AS an_total,
               COUNT(*) FILTER (WHERE room_type = 'Entire home/apt') AS an_inteira,
               COUNT(*) FILTER (WHERE room_type = 'Private room') AS an_quarto,
               COUNT(*) FILTER (WHERE room_type = 'Shared room') AS an_compart,
               COUNT(*) FILTER (WHERE room_type = 'Hotel room') AS an_hotel,
               COUNT(*) FILTER (WHERE room_type = 'Entire home/apt' AND availability_365 >= 180) AS an_inteira_disp180,
               COUNT(DISTINCT host_id) AS anfitrioes
        FROM listings WHERE codbairro IS NOT NULL GROUP BY 1, 2;
      CREATE VIEW agg_bairro AS
        SELECT p.periodo, b.codbairro, b.nome, b.regiao_adm, b.ap,
               c.Total_de_pessoas_2010 AS pop_2010, c.Total_de_pessoas_2022 AS pop_2022,
               c.Total_de_domicilios_2022 AS dom_total, c.Total_DP_2022 AS dp, c.Total_DC AS dc,
               c.Total_DP_Ocup_2010 AS dp_ocup_2010, c.Total_DP_Ocup_2022 AS dp_ocup,
               c.Total_DP_2022 - c.Total_DP_Ocup_2022 AS dp_nao_ocup,
               i.iptu_dom, i.iptu_casa, i.iptu_apto, i.iptu_res_total,
               COALESCE(a.an_total, 0) AS an_total, COALESCE(a.an_inteira, 0) AS an_inteira,
               COALESCE(a.an_quarto, 0) AS an_quarto, COALESCE(a.an_compart, 0) AS an_compart,
               COALESCE(a.an_hotel, 0) AS an_hotel, COALESCE(a.an_inteira_disp180, 0) AS an_inteira_disp180,
               COALESCE(a.anfitrioes, 0) AS anfitrioes
        FROM dim_bairro b
        CROSS JOIN (SELECT DISTINCT periodo FROM listings) p
        JOIN censo c USING (codbairro)
        LEFT JOIN iptu_bairro i USING (codbairro)
        LEFT JOIN anuncios_bairro a ON a.codbairro = b.codbairro AND a.periodo = p.periodo
        ORDER BY p.periodo, b.codbairro;
    """)
    agg = con.execute("SELECT * FROM agg_bairro").df()

    # Concordância entre o bairro geométrico e o campo neighbourhood do Inside Airbnb
    conc = con.execute("""
      SELECT l.periodo, COUNT(*) AS n,
             AVG(CASE WHEN b.nome = l.neighbourhood THEN 1 ELSE 0 END) AS concord,
             COUNT(*) FILTER (WHERE l.metodo_geo = 'proximo_300m') AS por_proximidade,
             COUNT(*) FILTER (WHERE l.metodo_geo = 'fora') AS fora
      FROM listings l LEFT JOIN dim_bairro b USING (codbairro) GROUP BY 1
    """).df()
    bo_ia = con.execute("""
      SELECT l.neighbourhood, COUNT(*) n FROM listings l WHERE codbairro = '165' AND periodo = ?
      GROUP BY 1 ORDER BY 2 DESC
    """, [args.principal]).df()

    # ---------------------------------------------------- saídas web
    # 1) geometria simplificada (TopoJSON, simplificação que preserva fronteiras)
    gdf_feats = []
    for cod, g in geoms.items():
        gdf_feats.append({"type": "Feature", "properties": {"c": cod},
                          "geometry": mapping(transform(TO_WGS, g))})
    fc = {"type": "FeatureCollection", "features": gdf_feats}
    topo = topojson.Topology(fc, prequantize=1e5, toposimplify=0.00008, object_name="bairros")
    with open(os.path.join(OUT, "bairros.topo.json"), "w") as fh:
        fh.write(topo.to_json())

    # 2) atributos por bairro (estáticos) + anúncios por período
    stat_cols = ["codbairro", "nome", "regiao_adm", "ap", "pop_2010", "pop_2022", "dom_total", "dp", "dc",
                 "dp_ocup_2010", "dp_ocup", "dp_nao_ocup", "iptu_dom", "iptu_casa", "iptu_apto", "iptu_res_total"]
    base = agg[agg.periodo == args.principal][stat_cols].copy()
    base = base.astype(object).where(base.notna(), None)
    an_cols = ["an_total", "an_inteira", "an_quarto", "an_compart", "an_hotel", "an_inteira_disp180", "anfitrioes"]
    anuncios = {per: {r.codbairro: [int(getattr(r, c)) for c in an_cols] for r in g.itertuples()}
                for per, g in agg.groupby("periodo")}
    bairros_json = {"campos_anuncios": an_cols, "bairros": base.to_dict("records"), "anuncios": anuncios,
                    "ap_nomes": AP_NOMES}
    with open(os.path.join(OUT, "bairros.json"), "w") as fh:
        json.dump(bairros_json, fh, ensure_ascii=False, separators=(",", ":"), default=lambda v: int(v))

    # 3) pontos por período: colunar e quantizado (1e-5 grau ≈ 1 m)
    order = {c: i for i, c in enumerate(base.codbairro)}
    for per, g in listings.groupby("periodo"):
        g = g[g.codbairro.notna()]
        lon0, lat0 = -43.80, -23.10
        pts = {"lon0": lon0, "lat0": lat0, "q": 1e-5,
               "x": ((g.longitude - lon0) / 1e-5).round().astype(int).tolist(),
               "y": ((g.latitude - lat0) / 1e-5).round().astype(int).tolist(),
               "t": g.room_type.map(ROOM).astype(int).tolist(),
               "b": g.codbairro.map(order).astype(int).tolist()}
        with open(os.path.join(OUT, f"pontos_{per}.json"), "w") as fh:
            json.dump(pts, fh, separators=(",", ":"))

    # 4) metadados, qualidade e conferências
    meta = {
        "gerado_em": date.today().isoformat(),
        "periodo_principal": args.principal,
        "periodos": periodos,
        "qualidade": quality,
        "conferencia_geo": {
            "max_dif_area_pct": round(float(area_check.dif_pct.abs().max()), 3),
            "por_periodo": conc.to_dict("records"),
            "barra_olimpica_neighbourhood_ia": bo_ia.to_dict("records"),
        },
        "iptu_tipologias": con.execute(
            "SELECT tipologia, SUM(tot_imoveis) n FROM iptu_logradouro GROUP BY 1 ORDER BY 2 DESC").df().to_dict("records"),
        "bairros_sem_iptu": con.execute(
            "SELECT nome FROM dim_bairro WHERE codbairro NOT IN (SELECT codbairro FROM iptu_bairro)").df().nome.tolist(),
    }
    with open(os.path.join(OUT, "meta.json"), "w") as fh:
        json.dump(meta, fh, ensure_ascii=False, indent=1, default=lambda v: v.item() if hasattr(v, "item") else str(v))

    # export de conferência em CSV
    agg.to_csv(os.path.join(ROOT, "data", "agregado_bairros.csv"), index=False)
    con.close()
    print("ok", {k: os.path.getsize(os.path.join(OUT, k)) for k in os.listdir(OUT)})
    print(conc)
    print(bo_ia.head())


if __name__ == "__main__":
    sys.exit(main())
