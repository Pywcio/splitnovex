from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1 import account, admin, auth, expenses, friends, groups, invitations, requests
from app.core.config import settings

app = FastAPI(
    title="SplitNoVEX API",
    version="0.2.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.FRONTEND_URL, "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/v1")
app.include_router(account.router, prefix="/v1")
app.include_router(friends.router, prefix="/v1")
app.include_router(groups.router, prefix="/v1")
app.include_router(invitations.router, prefix="/v1")
app.include_router(expenses.router, prefix="/v1")
app.include_router(requests.router, prefix="/v1")
app.include_router(admin.router, prefix="/v1")


@app.get("/v1/health", tags=["Health"])
def health_check():
    return {"status": "ok", "app": "SplitNoVEX"}