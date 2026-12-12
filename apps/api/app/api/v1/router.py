from fastapi import APIRouter

from app.api.v1.assistant import router as assistant_router
from app.api.v1.auth import router as auth_router
from app.api.v1.billing import router as billing_router
from app.api.v1.borrow import router as borrow_router
from app.api.v1.health import router as health_router
from app.api.v1.meta import router as meta_router
from app.api.v1.ml_demo import router as ml_demo_router
from app.api.v1.plan import router as plan_router
from app.api.v1.profile import router as profile_router
from app.api.v1.protect import router as protect_router
from app.api.v1.recurring import router as recurring_router

api_router = APIRouter()

api_router.include_router(health_router)
api_router.include_router(meta_router)
api_router.include_router(assistant_router)
api_router.include_router(auth_router)
api_router.include_router(profile_router)
api_router.include_router(plan_router)
api_router.include_router(protect_router)
api_router.include_router(recurring_router)
api_router.include_router(borrow_router)
api_router.include_router(billing_router)
api_router.include_router(ml_demo_router)
