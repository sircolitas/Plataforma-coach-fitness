from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
from datetime import date, timedelta
from pathlib import Path
import json
import random

app = FastAPI(title="HomeFit Ejecutivo V2 - API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Archivo local para persistir datos reales entre reinicios, meses y años
DATA_FILE = Path(__file__).parent / "data_store.json"

MONTH_NAMES_ES = {
    1: "Ene", 2: "Feb", 3: "Mar", 4: "Abr", 5: "May", 6: "Jun",
    7: "Jul", 8: "Ago", 9: "Sep", 10: "Oct", 11: "Nov", 12: "Dic"
}
DAY_NAMES_ES = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]

# Catálogo enriquecido con guía didáctica paso a paso
EXERCISES_DB = [
    {
        "id": "squat_chair",
        "name": "Sentadilla a la Silla",
        "pattern": "SQUAT",
        "equipment": ["BODYWEIGHT", "CHAIR"],
        "muscle": "Cuádriceps y Glúteos",
        "difficulty": "Principiante",
        "setup": "Párate frente a una silla firme, pies al ancho de los hombros y puntas ligeramente hacia afuera.",
        "steps": [
            "Lleva la cadera hacia atrás como si te fueras a sentar.",
            "Baja de forma controlada durante 3 segundos hasta rozar ligeramente el asiento (sin dejarte caer).",
            "Pausa 1 segundo y empuja el suelo con los talones para volver a ponerte de pie.",
            "Aprieta ligeramente los glúteos al llegar arriba."
        ],
        "breathing": "Inhala al bajar, exhala al subir.",
        "tip_ok": "Espalda recta, pecho arriba y rodillas alineadas con la punta de los pies.",
        "tip_err": "No dejes que las rodillas se junten hacia adentro ni te dejes caer de golpe.",
        "tempo": {"down": 3, "hold": 1, "up": 1},
        "reps": "12-15",
        "media_label": "🪑 Silla / Solo cuerpo"
    },
    {
        "id": "bulgarian_chair",
        "name": "Sentadilla Búlgara con Botellas/Mancuernas",
        "pattern": "SQUAT",
        "equipment": ["CHAIR", "DUMBBELL_LIGHT"],
        "muscle": "Glúteos y Cuádriceps (unilateral)",
        "difficulty": "Intermedio",
        "setup": "Sostén una botella o mancuerna en cada mano. Coloca el empeine de un pie atrás sobre la silla y da un paso largo al frente con la otra pierna.",
        "steps": [
            "Mantén el torso ligeramente inclinado hacia adelante para proteger la espalda.",
            "Baja la rodilla trasera hacia el suelo en 3 segundos.",
            "Sostén 2 segundos abajo manteniendo el equilibrio.",
            "Empuja con el talón del pie delantero para subir. Completa las repeticiones y cambia de pierna."
        ],
        "breathing": "Inhala bajando, exhala al empujar hacia arriba.",
        "tip_ok": "Todo el peso va en la pierna delantera; la silla solo sirve de apoyo.",
        "tip_err": "No des un paso demasiado corto que haga levantar el talón del pie delantero.",
        "tempo": {"down": 3, "hold": 2, "up": 1},
        "reps": "10/pierna",
        "media_label": "🪑 Silla + 🧴 Botellas / 3kg"
    },
    {
        "id": "pushup_band",
        "name": "Flexiones (Pecho) con Liga o Apoyado",
        "pattern": "PUSH",
        "equipment": ["BODYWEIGHT", "RESISTANCE_BAND"],
        "muscle": "Pecho, Hombros y Tríceps",
        "difficulty": "Intermedio",
        "setup": "Pasa la liga por detrás de tu espalda sujetando los extremos con las manos (o hazla sin liga apoyando rodillas si estás empezando). Colócate en posición de plancha.",
        "steps": [
            "Mantén el abdomen firme como una tabla.",
            "Dobla los codos en un ángulo de 45° respecto al cuerpo y baja el pecho hacia el suelo.",
            "Pausa 1 segundo casi rozando el piso.",
            "Empuja el suelo con fuerza hasta extender los brazos sin bloquear bruscamente los codos."
        ],
        "breathing": "Inhala al bajar, exhala al empujar.",
        "tip_ok": "Cuerpo en línea recta de cabeza a talones (o rodillas).",
        "tip_err": "No hundas la cadera ni abras los codos en 90° como una 'T'.",
        "tempo": {"down": 3, "hold": 1, "up": 1},
        "reps": "10-12",
        "media_label": "➰ Liga o Peso Corporal"
    },
    {
        "id": "pushup_desk",
        "name": "Flexiones Inclinadas en Escritorio/Silla",
        "pattern": "PUSH",
        "equipment": ["BODYWEIGHT", "CHAIR"],
        "muscle": "Pecho y Tríceps (bajo impacto)",
        "difficulty": "Principiante",
        "setup": "Apoya las manos firmemente en el borde de una silla estable o escritorio pegado a la pared. Camina los pies hacia atrás hasta formar una diagonal.",
        "steps": [
            "Aprieta abdomen y glúteos para mantener la espalda neutra.",
            "Flexiona los codos llevando el pecho hacia el borde de la silla.",
            "Haz una pausa de 1 segundo abajo.",
            "Empuja hasta volver a la posición inicial."
        ],
        "breathing": "Inhala bajando, exhala subiendo.",
        "tip_ok": "Asegúrate de que la silla no resbale antes de apoyarte.",
        "tip_err": "No mires al techo; mantén la mirada fija en un punto delante de tus manos.",
        "tempo": {"down": 2, "hold": 1, "up": 1},
        "reps": "12-15",
        "media_label": "🪑 Silla / Escritorio"
    },
    {
        "id": "row_band",
        "name": "Remo Inclinado pisando Liga o con Mochila",
        "pattern": "PULL",
        "equipment": ["RESISTANCE_BAND", "DUMBBELL_LIGHT"],
        "muscle": "Espalda alta y Bíceps",
        "difficulty": "Principiante",
        "setup": "Pisa el centro de la liga con ambos pies (o sujeta una mochila con libros/botellas). Inclina el torso 45° hacia adelante con la espalda bien recta.",
        "steps": [
            "Deja colgar los brazos frente a tus piernas sintiendo la tensión.",
            "Jala los codos hacia atrás y arriba, pegados al costado de tu cuerpo.",
            "Aprieta los omóplatos (escápulas) durante 2 segundos arriba.",
            "Regresa despacio en 3 segundos a la posición inicial."
        ],
        "breathing": "Exhala al jalar hacia ti, inhala al bajar.",
        "tip_ok": "Imagina que quieres guardar los codos en los bolsillos traseros.",
        "tip_err": "No redondees la espalda baja ni des tirones con el cuello.",
        "tempo": {"down": 3, "hold": 2, "up": 1},
        "reps": "12-15",
        "media_label": "➰ Liga + 🧴 3kg/Mochila"
    },
    {
        "id": "shoulder_press",
        "name": "Press Militar con Botellas o Mancuernas",
        "pattern": "VERTICAL_PUSH",
        "equipment": ["DUMBBELL_LIGHT", "BOTTLES"],
        "muscle": "Hombros y Tríceps",
        "difficulty": "Principiante",
        "setup": "De pie o sentado con la espalda recta, sostén las botellas/mancuernas a la altura de tus hombros con las palmas mirando al frente.",
        "steps": [
            "Activa el abdomen para evitar que la espalda baja se arquee.",
            "Empuja ambos brazos hacia arriba en línea recta hasta casi juntarlos sobre la cabeza.",
            "Sostén 1 segundo arriba.",
            "Baja controlando el peso durante 3 segundos hasta la altura de tus orejas/hombros."
        ],
        "breathing": "Exhala al subir las pesas, inhala al bajar.",
        "tip_ok": "Mantén las muñecas firmes y rectas, alineadas con los antebrazos.",
        "tip_err": "No dejes caer los brazos de golpe ni arquees la cintura hacia atrás.",
        "tempo": {"down": 3, "hold": 1, "up": 1},
        "reps": "12-15",
        "media_label": "🧴 Botellas / 1-3kg"
    },
    {
        "id": "plank_core",
        "name": "Plancha Abdominal Estática",
        "pattern": "CORE",
        "equipment": ["BODYWEIGHT"],
        "muscle": "Abdomen y Estabilidad Lumbar",
        "difficulty": "Principiante",
        "setup": "Apoya los antebrazos en el suelo o una alfombra (codos justo debajo de los hombros) y estira las piernas apoyando la punta de los pies.",
        "steps": [
            "Aprieta fuerte los glúteos y lleva el ombligo hacia adentro.",
            "Mantén la cabeza neutra mirando el suelo entre tus manos.",
            "Sostén la postura firme sin moverte durante el tiempo indicado.",
            "Si sientes presión en la espalda baja, apoya las rodillas."
        ],
        "breathing": "Respira de forma corta y constante por la nariz; nunca aguantes el aire.",
        "tip_ok": "El cuerpo debe verse como una línea recta y firme.",
        "tip_err": "No levantes la cadera como una montaña ni dejes caer la zona lumbar.",
        "tempo": {"down": 0, "hold": 30, "up": 0},
        "reps": "30-45 seg",
        "media_label": "🧘 Suelo / Alfombra"
    }
]

class RoutineRequest(BaseModel):
    duration_min: int
    equipment: List[str]
    lazy_mode: Optional[bool] = False

class SetValueRequest(BaseModel):
    value: int

class WorkoutLogRequest(BaseModel):
    duration_min: int


# --- GESTIÓN DE FECHAS REALES Y PERSISTENCIA ---
def load_store():
    if DATA_FILE.exists():
        return json.loads(DATA_FILE.read_text(encoding="utf-8"))
    today_str = date.today().isoformat()
    store = {
        "program_start_date": today_str,
        "water_goal": 10,
        "steps_goal": 7500,
        "daily_logs": {
            today_str: {"minutes": 0, "water": 0, "steps": 0}
        }
    }
    save_store(store)
    return store

def save_store(store):
    DATA_FILE.write_text(json.dumps(store, ensure_ascii=False, indent=2), encoding="utf-8")

def get_today_log(store):
    today_str = date.today().isoformat()
    if today_str not in store["daily_logs"]:
        store["daily_logs"][today_str] = {"minutes": 0, "water": 0, "steps": 0}
    return today_str, store["daily_logs"][today_str]

def get_week_of_month(d: date) -> int:
    return ((d.day - 1) // 7) + 1

def calculate_streak_weeks(logs: dict) -> int:
    today = date.today()
    current_monday = today - timedelta(days=today.weekday())
    streak = 0
    for w_offset in range(0, 52):
        monday = current_monday - timedelta(days=7 * w_offset)
        week_minutes = 0
        for i in range(7):
            d_str = (monday + timedelta(days=i)).isoformat()
            week_minutes += logs.get(d_str, {}).get("minutes", 0)
        if week_minutes > 0:
            streak += 1
        elif w_offset > 0:
            break
    return streak

def build_progress_response(store):
    today_str, today_log = get_today_log(store)
    current_year = date.today().year
    minutes_saved_year = sum(
        v.get("minutes", 0)
        for k, v in store["daily_logs"].items()
        if k.startswith(f"{current_year}-")
    )
    return {
        "date": today_str,
        "year": current_year,
        "water_glasses": today_log["water"],
        "water_goal": store.get("water_goal", 10),
        "steps": today_log["steps"],
        "steps_goal": store.get("steps_goal", 7500),
        "streak_weeks": calculate_streak_weeks(store["daily_logs"]),
        "minutes_saved": minutes_saved_year
    }


# --- ENDPOINTS ---
@app.get("/api/health")
def health_check():
    store = load_store()
    return {
        "status": "ok",
        "app": "HomeFit Ejecutivo V2",
        "today": date.today().isoformat(),
        "program_start_date": store["program_start_date"]
    }

@app.post("/api/v2/routine/generate")
def generate_routine(req: RoutineRequest):
    available_eq = set(req.equipment)
    available_eq.add("BODYWEIGHT")

    if req.lazy_mode or req.duration_min <= 15:
        selected = [EXERCISES_DB[0], EXERCISES_DB[3], EXERCISES_DB[6]]
        title = "Rutina Anti-Escritorio (Modo Pereza: 10-15 min)"
        finisher = "2 min de caminata suave en el sitio + estiramiento de cuello y espalda."
    else:
        selected = []
        for pattern in ["SQUAT", "PUSH", "PULL", "VERTICAL_PUSH", "CORE"]:
            candidates = [
                e for e in EXERCISES_DB
                if e["pattern"] == pattern and all(eq in available_eq for eq in e["equipment"])
            ]
            if not candidates:
                candidates = [e for e in EXERCISES_DB if e["pattern"] == pattern]
            if candidates:
                selected.append(candidates[0])

        title = f"Fuerza y Energía en Casa ({req.duration_min} min)"
        finisher = (
            "5 min intervalos de Soga (30s salto / 30s descanso)"
            if "JUMP_ROPE" in available_eq
            else "4 min circuito suave: Jumping Jacks sin salto + sentadilla rápida"
        )

    return {
        "title": title,
        "duration_min": 10 if req.lazy_mode else req.duration_min,
        "progression_mode": "TEMPO_AND_ELASTIC_TENSION",
        "exercises": selected,
        "finisher": finisher,
        "rest_sec": 45 if req.duration_min <= 20 else 60
    }

@app.post("/api/v2/exercise/substitute")
def substitute_exercise(current_id: str, pattern: str):
    alternatives = [e for e in EXERCISES_DB if e["id"] != current_id and e["pattern"] == pattern]
    if not alternatives:
        alternatives = [e for e in EXERCISES_DB if e["id"] != current_id]
    return random.choice(alternatives)

@app.get("/api/v2/progress")
def get_progress():
    store = load_store()
    save_store(store)
    return build_progress_response(store)

@app.post("/api/v2/progress/water")
def add_water():
    store = load_store()
    _, today_log = get_today_log(store)
    if today_log["water"] < 30:
        today_log["water"] += 1
    save_store(store)
    return build_progress_response(store)

@app.post("/api/v2/progress/water/remove")
def remove_water():
    store = load_store()
    _, today_log = get_today_log(store)
    if today_log["water"] > 0:
        today_log["water"] -= 1
    save_store(store)
    return build_progress_response(store)

@app.put("/api/v2/progress/water/set")
def set_water(req: SetValueRequest):
    store = load_store()
    _, today_log = get_today_log(store)
    today_log["water"] = max(0, min(30, req.value))
    save_store(store)
    return build_progress_response(store)

@app.put("/api/v2/progress/steps/set")
def set_steps(req: SetValueRequest):
    store = load_store()
    _, today_log = get_today_log(store)
    today_log["steps"] = max(0, min(100000, req.value))
    save_store(store)
    return build_progress_response(store)

@app.post("/api/v2/progress/workout-complete")
def complete_workout(req: WorkoutLogRequest):
    store = load_store()
    _, today_log = get_today_log(store)
    today_log["minutes"] += max(0, req.duration_min)
    save_store(store)
    return build_progress_response(store)

@app.get("/api/v2/history")
def get_history(period: str = "week", year: Optional[int] = None):
    store = load_store()
    today = date.today()
    target_year = year or today.year
    start_date = date.fromisoformat(store["program_start_date"])
    logs = store["daily_logs"]

    items = []

    if period == "week":
        # Lunes a Domingo de la semana actual real
        monday = today - timedelta(days=today.weekday())
        for i in range(7):
            d = monday + timedelta(days=i)
            key = d.isoformat()
            log = logs.get(key, {"minutes": 0, "water": 0, "steps": 0})
            label = "Hoy" if d == today else DAY_NAMES_ES[i]
            items.append({
                "label": label,
                "date": key,
                "minutes": log["minutes"],
                "water": log["water"],
                "steps": log["steps"]
            })

    elif period == "month":
        # Semanas reales del mes actual
        weeks = {}
        d = today.replace(day=1)
        while d.month == today.month:
            w = get_week_of_month(d)
            weeks.setdefault(w, {"minutes": 0, "water_sum": 0, "steps_sum": 0, "days": 0})
            log = logs.get(d.isoformat())
            if log:
                weeks[w]["minutes"] += log["minutes"]
                weeks[w]["water_sum"] += log["water"]
                weeks[w]["steps_sum"] += log["steps"]
                weeks[w]["days"] += 1
            d += timedelta(days=1)

        for w, data in sorted(weeks.items()):
            divisor = max(1, data["days"])
            items.append({
                "label": f"Sem {w}",
                "minutes": data["minutes"],
                "water": round(data["water_sum"] / divisor, 1),
                "steps": int(data["steps_sum"] / divisor)
            })

    else:  # period == "year"
        # Si es el año en que comenzó, arranca desde su mes de inicio.
        # Si ya cambió al año siguiente (ej. 2027), arranca automáticamente desde Ene en 0.
        start_month = start_date.month if start_date.year == target_year else 1
        end_month = today.month if target_year == today.year else 12

        for m in range(start_month, end_month + 1):
            m_logs = [
                v for k, v in logs.items()
                if k.startswith(f"{target_year}-{m:02d}-")
            ]
            divisor = max(1, len(m_logs))
            items.append({
                "label": MONTH_NAMES_ES[m],
                "minutes": sum(x["minutes"] for x in m_logs),
                "water": round(sum(x["water"] for x in m_logs) / divisor, 1),
                "steps": int(sum(x["steps"] for x in m_logs) / divisor)
            })

    total_min = sum(x["minutes"] for x in items)
    avg_water = round(sum(x["water"] for x in items) / max(1, len(items)), 1)
    avg_steps = int(sum(x["steps"] for x in items) / max(1, len(items)))

    return {
        "period": period,
        "year": target_year,
        "current_month": MONTH_NAMES_ES[today.month],
        "current_week_of_month": get_week_of_month(today),
        "program_start_date": store["program_start_date"],
        "summary": {
            "total_minutes": total_min,
            "avg_water": avg_water,
            "avg_steps": avg_steps
        },
        "items": items
    }
@app.post("/api/v2/progress/reset")
def reset_progress(scope: str = "year"):
    """
    scope = 'year': borra solo los registros del año actual (mantiene años anteriores)
    scope = 'all': reinicia todo el historial y fija hoy como nueva fecha de inicio
    """
    store = load_store()
    today = date.today()
    today_str = today.isoformat()

    if scope == "all":
        store["program_start_date"] = today_str
        store["daily_logs"] = {today_str: {"minutes": 0, "water": 0, "steps": 0}}
    else:
        current_year_prefix = f"{today.year}-"
        store["daily_logs"] = {
            k: v for k, v in store["daily_logs"].items()
            if not k.startswith(current_year_prefix)
        }
        store["daily_logs"][today_str] = {"minutes": 0, "water": 0, "steps": 0}

    save_store(store)
    return build_progress_response(store)
    
from fastapi.staticfiles import StaticFiles

FRONTEND_DIR = Path(__file__).parent.parent / "frontend"
if FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
