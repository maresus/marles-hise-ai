from __future__ import annotations
import json
from pathlib import Path
from typing import Any

_MODELI_PATH = Path(__file__).parent.parent.parent / "data" / "modeli.json"
_MODELI: list[dict] = []

def _load_modeli() -> list[dict]:
    global _MODELI
    if not _MODELI and _MODELI_PATH.exists():
        _MODELI = json.loads(_MODELI_PATH.read_text(encoding="utf-8"))
    return _MODELI

KORAKI = {
    1: {
        "vprasanje": "Kaj gradite?",
        "moznosti": ["Družinska hiša", "Manjša hiša ali nadomestna gradnja", "Individualna hiša po meri", "Poslovni ali turistični objekt"]
    },
    2: {
        "vprasanje": "Koliko spalnic?",
        "moznosti": ["1–2 spalnici", "3 spalnice", "4 ali več spalnic"]
    },
    3: {
        "vprasanje": "Kakšna velikost?",
        "moznosti": ["Do 90 m²", "90–130 m²", "130–180 m²", "180+ m²"]
    },
    4: {
        "vprasanje": "Kakšna streha?",
        "moznosti": ["Dvokapnica", "Enokapnica ali ravna", "Vseeno"]
    },
    5: {
        "vprasanje": "Posebne želje? (izberete lahko več)",
        "moznosti": ["Velika dnevna z odprto kuhinjo", "Dodatna soba / pisarna", "Pritličje brez stopnic", "Garaža ali nadstrešek", "Terasa ali atrij", "Dve kopalnici", "Možnost širitve"],
        "multi": True
    },
    6: {
        "vprasanje": "Do kam naj Marles gradi?",
        "moznosti": ["Montaža elementov", "Zunaj dokončan objekt", "Delni ključ", "Ključ v roke", "Še ne vem"],
        "opisi": {
            "Montaža elementov": "Samo strukturni elementi; fasada, streha in okna niso vključeni.",
            "Zunaj dokončan objekt": "Streha, fasada, okna in zunanja vrata — hiša je zaprta.",
            "Delni ključ": "Zunaj dokončano + instalacije (elektro, voda, ogrevanje) + kopalnice in tlaki.",
            "Ključ v roke": "Vse do vselitve: tlaki, ploščice, sanitarije, barvanje, stopnišče, notranja vrata.",
            "Še ne vem": "Svetovalec bo razložil prednosti vsakega paketa."
        }
    },
    7: {
        "vprasanje": "Kje ste s projektom?",
        "moznosti": ["Imam parcelo", "Parcela + lokacijska informacija", "Parcela + gradbeno dovoljenje", "Še iščem parcelo", "Samo zbiram informacije"]
    }
}

def nova_seja() -> dict:
    return {"korak": 1, "odgovori": {}, "rezultat": [], "aktiven": True, "pot": "tipska"}

def _filter_modeli(odgovori: dict) -> list[dict]:
    modeli = [m for m in _load_modeli() if m.get("aktualen", True)]

    # Filter spalnice
    spalnice_izbira = odgovori.get(2)
    if spalnice_izbira:
        if "1" in spalnice_izbira:
            modeli = [m for m in modeli if m["spalnice_min"] <= 2]
        elif "3 spalnice" in spalnice_izbira:
            modeli = [m for m in modeli if m["spalnice_min"] <= 3 <= m["spalnice_max"]]
        elif "4" in spalnice_izbira:
            modeli = [m for m in modeli if m["spalnice_max"] >= 4]

    # Filter velikost
    velikost_izbira = odgovori.get(3)
    if velikost_izbira:
        if "Do 90" in velikost_izbira:
            m2_min, m2_max = 0, 90
        elif "90" in velikost_izbira and "130" in velikost_izbira:
            m2_min, m2_max = 90, 130
        elif "130" in velikost_izbira and "180" in velikost_izbira:
            m2_min, m2_max = 130, 180
        else:  # 180+
            m2_min, m2_max = 180, 9999
        modeli = [m for m in modeli if not (m["m2_max"] < m2_min or m["m2_min"] > m2_max)]

    # Filter streha
    streha_izbira = odgovori.get(4)
    if streha_izbira and "Vseeno" not in streha_izbira:
        if "Enokapnica" in streha_izbira:
            modeli = [m for m in modeli if m["streha"] in ("enokapnica",)]
        elif "Dvokapnica" in streha_izbira:
            modeli = [m for m in modeli if m["streha"] == "dvokapnica"]

    return modeli

def _razvrsti(modeli: list[dict], odgovori: dict) -> list[dict]:
    zelje = odgovori.get(5, [])

    def score(m):
        s = 0
        if "Pritličje brez stopnic" in zelje and m.get("etaznost") == "pritlicje":
            s += 2
        if "Možnost širitve" in zelje and m.get("modularna"):
            s += 2
        # Bližje sredini razpona = višje
        sredina_izbire = {"Do 90": 70, "90–130": 110, "130–180": 155, "180+": 220}.get(
            odgovori.get(3, "90–130"), 110)
        razdalja = abs(((m["m2_min"] + m["m2_max"]) / 2) - sredina_izbire)
        s -= razdalja / 50
        return s

    return sorted(modeli, key=score, reverse=True)

def izracunaj_rezultat(odgovori: dict, sprosti: int = 0) -> dict:
    """Vrni do 3 priporočene modele. sprosti=1 sprosti streho, sprosti=2 sprosti velikost."""
    modeli = _filter_modeli(odgovori)

    if not modeli and sprosti == 0:
        return izracunaj_rezultat(odgovori, sprosti=1)

    if not modeli and sprosti == 1:
        # Sprosti streho
        odg2 = dict(odgovori)
        odg2.pop(4, None)
        modeli = _filter_modeli(odg2)
        if not modeli:
            return izracunaj_rezultat(odg2, sprosti=2)
        return {"modeli": _razvrsti(modeli, odgovori)[:3], "opomba": "Za izbrano streho ni modela; prikazujem vse strehe."}

    if not modeli and sprosti == 2:
        # Sprosti velikost za +-1 razred
        odg3 = dict(odgovori)
        vel = odg3.get(3, "")
        razredi = ["Do 90", "90–130", "130–180", "180+"]
        idx = next((i for i, r in enumerate(razredi) if r in vel), 1)
        alternatives = []
        if idx > 0:
            odg3[3] = razredi[idx - 1]
            alternatives += _filter_modeli(odg3)
        odg3[3] = razredi[min(idx + 1, len(razredi) - 1)]
        alternatives += _filter_modeli(odg3)
        alternatives = list({m["id"]: m for m in alternatives}.values())

        spalnice_msg = ""
        if odgovori.get(2):
            spalnice_msg = f"Za {odgovori[2].lower()} v razredu {vel}"
        return {
            "modeli": _razvrsti(alternatives, odgovori)[:3],
            "opomba": f"{spalnice_msg} ni modela v naši ponudbi; najbližji so:"
        }

    return {"modeli": _razvrsti(modeli, odgovori)[:3], "opomba": ""}

def naslednji_korak(konf: dict, odgovor: Any) -> dict:
    """Procesira odgovor in vrne posodobljeno stanje."""
    korak = konf["korak"]
    konf["odgovori"][korak] = odgovor

    # Posebni preskok za korak 1
    if korak == 1:
        if "meri" in str(odgovor).lower() or "individualna" in str(odgovor).lower():
            konf["pot"] = "individualna"
            konf["korak"] = 7
            konf["rezultat"] = []
            return konf
        elif "poslovni" in str(odgovor).lower() or "turistični" in str(odgovor).lower():
            konf["pot"] = "b2b"
            konf["korak"] = 7
            konf["rezultat"] = []
            return konf

    # Po koraku 4 izračunaj preliminarni rezultat
    if korak >= 4:
        rez = izracunaj_rezultat(konf["odgovori"])
        konf["rezultat"] = rez["modeli"]
        konf["opomba"] = rez.get("opomba", "")

    # Napreduj na naslednji korak (max 7)
    if korak < 7:
        konf["korak"] = korak + 1
    else:
        konf["korak"] = 8  # Konec — obrazec

    return konf

def konf_v_besedilo(konf: dict) -> str:
    """Formatira stanje za sistem prompt."""
    if not konf.get("aktiven"):
        return ""

    lines = [f"Korak: {konf['korak']}/7"]
    for k, v in konf.get("odgovori", {}).items():
        ime = KORAKI.get(k, {}).get("vprasanje", f"Korak {k}")
        lines.append(f"  {k}. {ime}: {v}")

    if konf.get("rezultat"):
        lines.append("Priporočeni modeli:")
        for m in konf["rezultat"]:
            spalnice = f"{m['spalnice_min']}–{m['spalnice_max']}" if m['spalnice_min'] != m['spalnice_max'] else str(m['spalnice_min'])
            m2 = f"{m['m2_min']}–{m['m2_max']}" if m['m2_min'] != m['m2_max'] else str(m['m2_min'])
            lines.append(f"  - {m['linija']} {m['ime']}: {m2} m², {spalnice} spalnice, {m['streha']}, URL: {m['url']}")
        if konf.get("opomba"):
            lines.append(f"Opomba: {konf['opomba']}")

    if konf.get("pot") == "individualna":
        lines.append("Pot: individualna hiša po meri -> https://www.marles.com/forever-mine")
    elif konf.get("pot") == "b2b":
        lines.append("Pot: poslovni/turistični objekt -> https://www.marles.com/b2b")

    return "\n".join(lines)
