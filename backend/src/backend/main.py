from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend.api.accounts import router as accounts_router
from backend.api.assistant import router as assistant_router
from backend.api.auth import router as auth_router
from backend.api.budgets import router as budgets_router
from backend.api.categories import router as categories_router
from backend.api.movements import router as movements_router
from backend.api.recurring_movements import router as recurring_movements_router
from backend.api.users import router as users_router
from backend.core.config import settings
from backend.exceptions.account import (
    AccountAlreadyExistsError,
    AccountHasMovementsError,
    AccountNotFoundError,
    DefaultAccountDeletionError,
    InvalidBalanceError,
)
from backend.exceptions.assistant import (
    AssistantProtocolError,
    AssistantTimeoutError,
    AssistantUnavailableError,
    PendingActionAlreadyConsumedError,
    PendingActionExpiredError,
    PendingActionNotFoundError,
)
from backend.exceptions.budget import BudgetAlreadyExistsError
from backend.exceptions.category import (
    CategoryAlreadyExistsError,
    CategoryHasMovementsError,
)
from backend.exceptions.movement import (
    InvalidAmountError,
    InvalidCategoryError,
    InvalidCurrencyError,
    InvalidTransferError,
    MovementNotFoundError,
)
from backend.exceptions.recurring import InvalidRecurringMovementError
from backend.exceptions.user import (
    EmailAlreadyExistsError,
    InvalidCurrentPasswordError,
    LastActiveAdminError,
)

app = FastAPI(title="MoneyAssistant")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(AccountAlreadyExistsError)
async def account_already_exists_handler(
    _request: Request, _exc: AccountAlreadyExistsError
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={
            "status": status.HTTP_409_CONFLICT,
            "body": {"message": "Account name already exists"},
        },
    )


@app.exception_handler(AccountNotFoundError)
async def account_not_found_handler(
    _request: Request, _exc: AccountNotFoundError
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content={
            "status": status.HTTP_422_UNPROCESSABLE_CONTENT,
            "body": {"message": "Account not found or not owned by user"},
        },
    )


@app.exception_handler(AccountHasMovementsError)
async def account_has_movements_handler(
    _request: Request, _exc: AccountHasMovementsError
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={
            "status": status.HTTP_409_CONFLICT,
            "body": {"message": "Account has movements and cannot be deleted"},
        },
    )


@app.exception_handler(DefaultAccountDeletionError)
async def default_account_deletion_handler(
    _request: Request, _exc: DefaultAccountDeletionError
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={
            "status": status.HTTP_409_CONFLICT,
            "body": {"message": "Default account cannot be deleted"},
        },
    )


@app.exception_handler(InvalidBalanceError)
async def invalid_balance_handler(
    _request: Request, _exc: InvalidBalanceError
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content={
            "status": status.HTTP_422_UNPROCESSABLE_CONTENT,
            "body": {
                "message": (
                    "Opening balance must be between "
                    "-999999999999.99 and 999999999999.99"
                ),
            },
        },
    )


@app.exception_handler(BudgetAlreadyExistsError)
async def budget_already_exists_handler(
    _request: Request, _exc: BudgetAlreadyExistsError
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={
            "status": status.HTTP_409_CONFLICT,
            "body": {
                "message": (
                    "A budget already exists for this category and period"
                ),
            },
        },
    )


@app.exception_handler(InvalidRecurringMovementError)
async def invalid_recurring_movement_handler(
    _request: Request, _exc: InvalidRecurringMovementError
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content={
            "status": status.HTTP_422_UNPROCESSABLE_CONTENT,
            "body": {
                "message": (
                    "Invalid recurring movement: only monthly income/expense "
                    "templates with end_date on or after start_date are supported"
                ),
            },
        },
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


@app.exception_handler(InvalidCurrentPasswordError)
async def invalid_current_password_handler(
    _request: Request, _exc: InvalidCurrentPasswordError
) -> JSONResponse:
    # Not 401: the frontend reads 401 as an expired session (ADR-0013).
    return JSONResponse(
        status_code=status.HTTP_400_BAD_REQUEST,
        content={
            "status": status.HTTP_400_BAD_REQUEST,
            "body": {"message": "Current password is incorrect"},
        },
    )


@app.exception_handler(LastActiveAdminError)
async def last_active_admin_handler(
    _request: Request, _exc: LastActiveAdminError
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={
            "status": status.HTTP_409_CONFLICT,
            "body": {"message": "The last active admin cannot be deactivated"},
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


@app.exception_handler(MovementNotFoundError)
async def movement_not_found_handler(
    _request: Request,
    _exc: MovementNotFoundError,
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_404_NOT_FOUND,
        content={
            "status": status.HTTP_404_NOT_FOUND,
            "body": {
                "message": "Movement not found",
            },
        },
    )


@app.exception_handler(InvalidCategoryError)
async def invalid_movement_category_handler(
    _request: Request,
    _exc: InvalidCategoryError,
) -> JSONResponse:
    # Identical body for foreign and nonexistent categories (no leak).
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content={
            "status": status.HTTP_422_UNPROCESSABLE_CONTENT,
            "body": {
                "message": "Category not found or not owned by user",
            },
        },
    )


@app.exception_handler(InvalidAmountError)
async def invalid_movement_amount_handler(
    _request: Request,
    _exc: InvalidAmountError,
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content={
            "status": status.HTTP_422_UNPROCESSABLE_CONTENT,
            "body": {
                "message": (
                    "Amount must be greater than 0 and at most 999999999999.99"
                ),
            },
        },
    )


@app.exception_handler(InvalidTransferError)
async def invalid_transfer_handler(
    _request: Request, _exc: InvalidTransferError
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content={
            "status": status.HTTP_422_UNPROCESSABLE_CONTENT,
            "body": {
                "message": (
                    "Invalid transfer: requires two different owned accounts "
                    "and no category"
                ),
            },
        },
    )


@app.exception_handler(InvalidCurrencyError)
async def invalid_movement_currency_handler(
    _request: Request,
    _exc: InvalidCurrencyError,
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content={
            "status": status.HTTP_422_UNPROCESSABLE_CONTENT,
            "body": {
                "message": "Only COP is supported",
            },
        },
    )


@app.exception_handler(AssistantUnavailableError)
async def assistant_unavailable_handler(
    _request: Request, _exc: AssistantUnavailableError
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content={
            "status": status.HTTP_503_SERVICE_UNAVAILABLE,
            "body": {"message": "Assistant is unavailable"},
        },
    )


@app.exception_handler(AssistantTimeoutError)
async def assistant_timeout_handler(
    _request: Request, _exc: AssistantTimeoutError
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_504_GATEWAY_TIMEOUT,
        content={
            "status": status.HTTP_504_GATEWAY_TIMEOUT,
            "body": {"message": "Assistant request timed out"},
        },
    )


@app.exception_handler(AssistantProtocolError)
async def assistant_protocol_handler(
    _request: Request, _exc: AssistantProtocolError
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_502_BAD_GATEWAY,
        content={
            "status": status.HTTP_502_BAD_GATEWAY,
            "body": {"message": "Assistant returned an invalid response"},
        },
    )


@app.exception_handler(PendingActionNotFoundError)
async def pending_action_not_found_handler(
    _request: Request, _exc: PendingActionNotFoundError
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_404_NOT_FOUND,
        content={
            "status": status.HTTP_404_NOT_FOUND,
            "body": {"message": "Pending action not found"},
        },
    )


@app.exception_handler(PendingActionExpiredError)
async def pending_action_expired_handler(
    _request: Request, _exc: PendingActionExpiredError
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_410_GONE,
        content={
            "status": status.HTTP_410_GONE,
            "body": {"message": "Pending action has expired"},
        },
    )


@app.exception_handler(PendingActionAlreadyConsumedError)
async def pending_action_consumed_handler(
    _request: Request, _exc: PendingActionAlreadyConsumedError
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={
            "status": status.HTTP_409_CONFLICT,
            "body": {"message": "Pending action was already confirmed"},
        },
    )


app.include_router(users_router)
app.include_router(accounts_router)
app.include_router(assistant_router)
app.include_router(auth_router)
app.include_router(budgets_router)
app.include_router(categories_router)
app.include_router(movements_router)
app.include_router(recurring_movements_router)


@app.get("/health")
async def health():
    return {"status": "ok"}
