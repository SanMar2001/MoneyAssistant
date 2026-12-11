"""set category fk on delete restrict

Revision ID: 57a9a9ae0a94
Revises: 798da5c8dae3
Create Date: 2026-12-11 17:48:19.080013

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "57a9a9ae0a94"
down_revision: str | Sequence[str] | None = "798da5c8dae3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Original FK was auto-named by PostgreSQL when created without an explicit
# name in revision 072ae66ec1ce (verified as ``movements_category_id_fkey``).
_ORIGINAL_FK = "movements_category_id_fkey"
_EXPLICIT_FK = "fk_movements_category_id_categories"


def upgrade() -> None:
    """Upgrade schema."""
    op.drop_constraint(_ORIGINAL_FK, "movements", type_="foreignkey")
    op.create_foreign_key(
        _EXPLICIT_FK,
        "movements",
        "categories",
        ["category_id"],
        ["id"],
        ondelete="RESTRICT",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint(_EXPLICIT_FK, "movements", type_="foreignkey")
    op.create_foreign_key(
        _ORIGINAL_FK,
        "movements",
        "categories",
        ["category_id"],
        ["id"],
    )
