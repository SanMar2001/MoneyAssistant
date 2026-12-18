class AccountNotFoundError(Exception):
    pass


class AccountAlreadyExistsError(Exception):
    pass


class AccountHasMovementsError(Exception):
    pass


class DefaultAccountDeletionError(Exception):
    pass


class InvalidBalanceError(Exception):
    pass
