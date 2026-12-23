class AssistantError(Exception):
    pass


class AssistantUnavailableError(AssistantError):
    pass


class AssistantTimeoutError(AssistantError):
    pass


class AssistantProtocolError(AssistantError):
    pass


class PendingActionNotFoundError(AssistantError):
    pass


class PendingActionExpiredError(AssistantError):
    pass


class PendingActionAlreadyConsumedError(AssistantError):
    pass
