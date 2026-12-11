from uuid import UUID

from pydantic import BaseModel, field_validator

MAX_CATEGORY_NAME_LENGTH = 100


class _CategoryNamePayload(BaseModel):
    name: str

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Category name must not be empty")
        if len(value) > MAX_CATEGORY_NAME_LENGTH:
            raise ValueError(
                f"Category name must be at most {MAX_CATEGORY_NAME_LENGTH} "
                "characters"
            )
        return value


class CategoryCreate(_CategoryNamePayload):
    pass


class CategoryUpdate(_CategoryNamePayload):
    pass


class CategoryResponse(BaseModel):
    id: UUID
    name: str

    model_config = {
        "from_attributes": True,
    }
