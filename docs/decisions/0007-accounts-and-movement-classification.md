# ADR-0007: Simple accounts and ordinary income/expense movements

- **Status:** Accepted
- **Date:** 2026-12-14
- **Deciders:** Project owner
- **Relates to:** ADR-0001, ADR-0002, B5

## Context

The current ledger records income and expenses with a category, but does not
record where the money was held or spent. The product needs to distinguish
physical cash from bank accounts without modeling counterparties or making
internal transfers a special ledger operation.

## Decision

1. Keep movement direction as `income` or `expense` per ADR-0002. A movement
   references the user's account where the money was received or spent.
2. Create one owner-scoped default account named **Efectivo** for each user.
   It represents physical cash. Provision it as part of user/account setup;
   it is not a shared global account.
3. Let each user add their bank accounts. Account records contain only the
   minimal bank/account label needed to identify the account; no account
   number, recipient, or external source account is required.
4. Do not model a payment to another person as an inter-account transfer.
   Record it as an ordinary expense against the source account, with the
   expense's real category (for example, `Comida`) and an optional description
   such as `Transferencia a un amigo por comida`.
5. Do not introduce a `transfer` movement type or a special `Transferencia`
   category for these payments. Transfers between the user's own accounts are
   outside this decision and must not be inferred from an expense description.
6. Keep accounts and movements scoped to their authenticated owner, consistent
   with ADR-0001. All current movement currency rules remain COP per ADR-0002.

## Alternatives considered

- Treat every payment made through a bank transfer as a `Transferencia`
  expense category: rejected because it hides the spending purpose in category
  summaries.
- Model beneficiaries and external source accounts: rejected because they are
  not needed for the owner's spending review.
- Model transfers between the user's own accounts now: deferred; they require
  source and destination accounts and rules that distinguish transfers from
  income and expenses.

## Consequences and unresolved implementation details

- Adding account association changes the movement domain and will require a
  migration, API/schema changes, owner-scoped validation, and tests before B5
  can be considered implemented.
- The default Efectivo account must be provisioned per user, including for
  existing users during rollout; it must never be a global account shared
  between owners.
- Opening balances and account-balance calculation are not decided here. Do
  not claim that account balances are available until a follow-up decision
  defines their semantics.
- This ADR records product semantics; it does not claim that accounts or
  account-linked movements exist in the current code.
