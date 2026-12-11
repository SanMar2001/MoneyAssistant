from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend.api.auth import router as auth_router
from backend.api.categories import router as categories_router
from backend.api.users import router as users_router
from backend.core.config import settings
from backend.exceptions.category import (
    CategoryAlreadyExistsError,
    CategoryHasMovementsError,
)
from backend.exceptions.user import EmailAlreadyExistsError

app = FastAPI(title="MoneyAssistant")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(EmailAlreadyExistsError)
async def email_already_exists_handler(
    _request: Request,
    _exc: EmailAlreadyExistsError,
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={
            "status": status.HTTP_409_CONFLICT,
            "body": {
                "message": "A user with this email already exists",
            },
        },
    )


@app.exception_handler(CategoryAlreadyExistsError)
async def category_already_exists_handler(
    _request: Request,
    _exc: CategoryAlreadyExistsError,
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={
            "status": status.HTTP_409_CONFLICT,
            "body": {
                "message": "A category with this name already exists",
            },
        },
    )


@app.exception_handler(CategoryHasMovementsError)
async def category_has_movements_handler(
    _request: Request,
    _exc: CategoryHasMovementsError,
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={
            "status": status.HTTP_409_CONFLICT,
            "body": {
                "message": "Category has movements and cannot be deleted",
            },
        },
    )


app.include_router(users_router)
app.include_router(auth_router)
app.include_router(categories_router)


@app.get("/health")
async def health():
    return {"status": "ok"}
