// Spanish copy and reference shape: en.ts must define exactly these keys.
// Never translate user data (names, descriptions) or the MoneyAssistant brand.
export const es = {
  meta: {
    description: "Asistente de finanzas personales que funciona en tu equipo.",
    signInTitle: "Iniciar sesión · MoneyAssistant",
  },
  shell: {
    skipToContent: "Saltar al contenido",
    mainNav: "Principal",
    movementsNav: "Secciones de Movimientos",
    nav: {
      home: "Inicio",
      accounts: "Cuentas",
      categories: "Categorías",
      movements: "Movimientos",
      budgets: "Presupuestos",
      recurring: "Recurrentes",
      assistant: "Asistente",
    },
    signOut: "Salir",
    signingOut: "Saliendo…",
    signOutFailed: "No se pudo cerrar la sesión. Inténtalo de nuevo.",
    signOutNetwork: "No se pudo conectar con el servidor. Inténtalo de nuevo.",
    language: "Idioma",
    theme: "Tema",
    themes: { system: "Sistema", light: "Claro", dark: "Oscuro" },
  },
  login: {
    tagline: "Inicia sesión para ver tu cuenta.",
    email: "Correo electrónico",
    password: "Contraseña",
    submit: "Iniciar sesión",
    submitting: "Iniciando sesión…",
    errors: {
      emailInvalid: "Escribe un correo electrónico válido.",
      passwordRequired: "Escribe tu contraseña.",
      credentials: "El correo o la contraseña no son correctos. Tras 3 intentos fallidos, la cuenta se bloquea durante 5 minutos.",
      invalidRequest: "Escribe un correo y una contraseña válidos.",
      fallback: "No se pudo iniciar sesión. Inténtalo de nuevo.",
    },
  },
  password: {
    title: "Contraseña",
    description: "Al cambiarla se cierran tus demás sesiones; esta sigue abierta.",
    current: "Contraseña actual",
    next: "Contraseña nueva",
    confirmation: "Confirma la contraseña nueva",
    hint: "De 8 a 128 caracteres; no puede tener solo espacios.",
    submit: "Cambiar contraseña",
    saved: "Contraseña actualizada. Se cerraron tus demás sesiones.",
    errors: {
      currentRequired: "Escribe tu contraseña actual.",
      wrong_current_password: "La contraseña actual no es correcta.",
      invalid_password: "Usa de 8 a 128 caracteres y no solo espacios.",
      mismatch: "Las contraseñas no coinciden.",
      fallback: "No se pudo cambiar la contraseña. Inténtalo de nuevo.",
    },
  },
  common: {
    loading: "Cargando…",
    save: "Guardar",
    saveChanges: "Guardar cambios",
    saving: "Guardando…",
    creating: "Creando…",
    cancel: "Cancelar",
    edit: "Editar",
    delete: "Eliminar",
    deleting: "Eliminando…",
    confirmDelete: "Sí, eliminar",
    editItem: (item: string) => `Editar ${item}`,
    deleteItem: (item: string) => `Eliminar ${item}`,
    confirmDeleteItem: (name: string) =>
      `¿Eliminar “${name}”? Esta acción no se puede deshacer.`,
    newNameFor: (name: string) => `Nuevo nombre para ${name}`,
    accessDenied: "Acceso denegado",
    loadTimeout: "El servidor tardó demasiado en responder. Inténtalo de nuevo.",
    loadNetwork: "No se pudo conectar con el backend. Comprueba que esté activo.",
    type: "Tipo",
    category: "Categoría",
    account: "Cuenta",
    amount: "Monto",
    descriptionOptional: "Descripción (opcional)",
    types: {
      income: "Ingreso",
      expense: "Gasto",
      transfer: "Transferencia",
    },
    defaultSuffix: " (predeterminada)",
    unknownAccount: "Cuenta desconocida",
    unknownCategory: "Categoría desconocida",
    noCategoriesTitle: "Aún no hay categorías",
    createCategory: "Crear una categoría",
    noAccountsTitle: "Aún no hay cuentas",
    manageAccounts: "Administrar cuentas",
    nameHint:
      "De 1 a 100 caracteres; se ignoran los espacios al inicio y al final.",
    amountHint: "Usa punto decimal y hasta 2 decimales. Moneda: COP.",
    errors: {
      network:
        "No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.",
      forbidden_origin:
        "La solicitud se bloqueó por seguridad. Recarga la página e inténtalo de nuevo.",
      upstream_timeout:
        "El servidor tardó demasiado en responder. Inténtalo de nuevo.",
      upstream_unavailable:
        "El servidor no está disponible. Inténtalo de nuevo en unos minutos.",
      nameTooLong: "Usa como máximo 100 caracteres.",
      descriptionTooLong: "Usa como máximo 255 caracteres.",
      categoryRequired: "Elige una categoría.",
      accountRequired: "Elige una cuenta.",
      amountRequired: "Escribe un monto.",
      amountPositive: "Escribe un monto mayor que 0.",
      tooManyDecimals: "Usa como máximo 2 decimales.",
      amountFormat:
        "Usa solo números y hasta 2 decimales con punto, por ejemplo 12.50.",
      dateFormat: "Usa una fecha con el formato AAAA-MM-DD.",
    },
  },
  charts: {
    income: "Ingresos",
    expense: "Gastos",
    accounts: "Cuentas",
    budgets: "Presupuestos",
    movements: "Movimientos",
  },
  budgetProgress: {
    label: "Avance del presupuesto",
    used: (percent: number) => `${percent} % usado`,
    over: "Excedido",
  },
  notFound: {
    title: "Página no encontrada",
    description: "Esa página no existe.",
    link: "Ir al inicio",
  },
  error: {
    title: "Algo salió mal",
    alertTitle: "No se pudo cargar esta página",
    description:
      "Ocurrió un error inesperado. Inténtalo de nuevo o recarga la página.",
    retry: "Intentar de nuevo",
  },
  home: {
    title: "Resumen financiero",
    description:
      "Saldos de tus cuentas, y los ingresos, gastos y balance del mes seleccionado.",
    forbidden: "No tienes permiso para consultar este resumen (403).",
    loadFailed: "No se pudo cargar el resumen. Inténtalo de nuevo más tarde.",
    loadFailedTitle: "No se pudo cargar el resumen",
    dueTitle: (count: number) =>
      count === 1
        ? "Hay 1 movimiento recurrente pendiente"
        : `Hay ${count} movimientos recurrentes pendientes`,
    dueHint:
      "Los saldos, el resumen y los presupuestos no los incluyen hasta que los generes.",
    dueLink: "Revisar y generar",
    dueFailed:
      "No se pudo comprobar si hay movimientos pendientes. Inténtalo de nuevo más tarde.",
    dueFailedTitle: "No se pudieron consultar los recurrentes",
    accounts: "Saldos actuales",
    accountsHint: "Por cuenta, en COP. No dependen del mes elegido.",
    accountsFailed:
      "No se pudieron cargar los saldos. Inténtalo de nuevo más tarde.",
    accountsFailedTitle: "No se pudieron cargar los saldos",
    addMovement: "Registrar un movimiento",
    selectMonth: "Seleccionar mes",
    previousMonth: "Mes anterior",
    nextMonth: "Mes siguiente",
    emptyTitle: (month: string) => `No hay movimientos en ${month}`,
    emptyDescription:
      "Cuando registres ingresos o gastos, aparecerán aquí. Puedes empezar en",
    emptyLink: "Movimientos",
    totalsFor: (month: string) => `Totales de ${month}`,
    netBalance: "Balance neto",
    income: "Ingresos",
    expense: "Gastos",
    comparison: "Comparación mensual",
    byCategory: "Movimientos por categoría",
    byCategoryHint: "Totales del mes en COP",
    noIncome: "Sin ingresos este mes.",
    noExpense: "Sin gastos este mes.",
    noCategoryData: "Aún no hay datos por categoría para este mes.",
    budgets: "Presupuestos del mes",
    budgetsHint: "Límites por categoría en COP.",
    manageBudgets: "Administrar presupuestos",
    budgetsFailed:
      "No se pudieron cargar los presupuestos. Inténtalo de nuevo más tarde.",
    budgetsFailedTitle: "No se pudieron cargar los presupuestos",
    noBudgets: (month: string) => `No hay presupuestos definidos para ${month}.`,
    budget: "Presupuesto",
    spent: "Gastado",
    remaining: "Restante",
  },
  accounts: {
    title: "Cuentas",
    description:
      "Consulta tus saldos, saldos iniciales e historial mensual. Solo tú puedes ver y cambiar tus cuentas.",
    forbidden: "No tienes permiso para ver las cuentas (403).",
    loadFailed: "No se pudieron cargar tus cuentas. Inténtalo de nuevo más tarde.",
    loadFailedTitle: "No se pudieron cargar tus cuentas",
    newHeading: "Nueva cuenta",
    name: "Nombre de la cuenta",
    openingBalanceOptional: "Saldo inicial (opcional)",
    openingBalanceNewHint:
      "Opcional. Usa punto decimal y hasta 2 decimales; puede ser negativo. Si lo dejas vacío, será 0.00 COP.",
    openingBalanceHint:
      "Usa punto decimal y hasta 2 decimales; puede ser negativo.",
    create: "Crear cuenta",
    listHeading: "Tus cuentas",
    emptyDescription: "Crea una cuenta arriba para empezar a seguir tus saldos.",
    openingBalanceFor: (name: string) => `Saldo inicial de ${name}`,
    defaultBadge: "Cuenta predeterminada",
    openingBalance: "Saldo inicial",
    currentBalance: "Saldo actual",
    defaultNote: "La cuenta predeterminada no se puede eliminar.",
    keep: "Conservar cuenta",
    history: "Historial de saldos",
    historyAccount: "Cuenta del historial de saldos",
    historyFailedTitle: "No se pudo cargar el historial de saldos",
    historyFailed:
      "No se pudo cargar el historial de saldos. Inténtalo de nuevo más tarde.",
    historyForbidden:
      "No tienes permiso para ver este historial de saldos (403).",
    historyLoading: "Cargando el historial de saldos…",
    balanceAt: (date: string) => `Saldo al ${date}`,
    historyEmptyTitle: "Aún no hay historial de saldos",
    historyEmptyDescription:
      "Los movimientos de esta cuenta aparecerán aquí por mes.",
    errors: {
      duplicate_account: "Ya existe una cuenta con ese nombre.",
      default_account: "La cuenta predeterminada no se puede eliminar.",
      account_in_use:
        "Esta cuenta tiene movimientos y no se puede eliminar. Primero elimina o cambia de cuenta sus movimientos.",
      invalid_account: "Revisa el nombre de la cuenta y el saldo inicial.",
      forbidden: "No tienes permiso para cambiar las cuentas (403).",
      not_found: "Esa cuenta ya no existe. Recarga la página.",
      nameRequired: "Escribe un nombre para la cuenta.",
      openingBalanceRequired: "Escribe un saldo inicial.",
      openingBalanceFormat:
        "Usa solo números y hasta 2 decimales con punto, por ejemplo -25.56.",
      fallback: "No se pudo guardar el cambio. Inténtalo de nuevo.",
    },
  },
  categories: {
    title: "Categorías",
    description:
      "Las categorías agrupan tus movimientos. Solo tú puedes verlas y cambiarlas.",
    forbidden: "No tienes permiso para ver las categorías (403).",
    loadFailed:
      "No se pudieron cargar tus categorías. Inténtalo de nuevo más tarde.",
    loadFailedTitle: "No se pudieron cargar tus categorías",
    newHeading: "Nueva categoría",
    name: "Nombre de la categoría",
    create: "Crear categoría",
    listHeading: "Tus categorías",
    emptyDescription: "Crea una categoría arriba para organizar tus movimientos.",
    keep: "Conservar categoría",
    errors: {
      duplicate_name: "Ya existe una categoría con ese nombre.",
      category_in_use:
        "Esta categoría tiene movimientos y no se puede eliminar. Primero elimina o cambia de categoría sus movimientos.",
      invalid_name: "Escribe un nombre de 1 a 100 caracteres.",
      forbidden: "No tienes permiso para cambiar las categorías (403).",
      not_found: "Esa categoría ya no existe. Recarga la página.",
      nameRequired: "Escribe un nombre para la categoría.",
      fallback: "No se pudo guardar el cambio. Inténtalo de nuevo.",
    },
  },
  movements: {
    title: "Movimientos",
    description:
      "Registra ingresos, gastos y transferencias. Solo tú puedes verlos y cambiarlos.",
    forbidden: "No tienes permiso para ver los movimientos (403).",
    loadFailed:
      "No se pudieron cargar tus movimientos. Inténtalo de nuevo más tarde.",
    loadFailedTitle: "No se pudieron cargar tus movimientos",
    needCategory:
      "Necesitas al menos una categoría antes de registrar movimientos.",
    needAccount: "Necesitas al menos una cuenta antes de registrar movimientos.",
    newHeading: "Nuevo movimiento",
    editHeading: "Editar movimiento",
    transferTypeLocked: "El tipo de una transferencia no se puede cambiar.",
    fromAccount: "Cuenta de origen",
    toAccount: "Cuenta de destino",
    chooseAccount: "Elige una cuenta",
    date: "Fecha",
    accountsNote: "Las cuentas se administran por separado.",
    add: "Agregar movimiento",
    filters: "Filtros",
    filterCategory: "Filtrar por categoría",
    filterType: "Filtrar por tipo",
    allCategories: "Todas las categorías",
    allTypes: "Todos los tipos",
    listHeading: "Tus movimientos",
    emptyTitle: (month: string) => `No hay movimientos en ${month}`,
    emptyDescription: "Registra un ingreso o gasto con el formulario de arriba, o cambia de mes.",
    noMatchTitle: "Ningún movimiento coincide con estos filtros",
    noMatchDescription: "Prueba con otras fechas, categoría, cuenta o tipo, o cambia de mes.",
    clearFilters: "Quitar filtros",
    filterAccount: "Filtrar por cuenta",
    fromDate: "Desde",
    toDate: "Hasta",
    rangeHint: "Un rango de fechas reemplaza al mes.",
    allAccounts: "Todas las cuentas",
    applyFilters: "Aplicar filtros",
    recurringMark: "Recurrente",
    transferLabel: (from: string, to: string, amount: string, date: string) =>
      `${from} a ${to}, ${amount}, ${date}`,
    movementLabel: (category: string, amount: string, date: string) =>
      `${category}, ${amount}, ${date}`,
    confirmDeleteTransfer: (amount: string, from: string, to: string) =>
      `¿Eliminar esta transferencia de ${amount} de ${from} a ${to}? Se quitará de tus movimientos.`,
    confirmDeleteMovement: (amount: string, category: string) =>
      `¿Eliminar este movimiento de ${amount} en ${category}? Se quitará de tus movimientos.`,
    keep: "Conservar movimiento",
    errors: {
      invalid_movement:
        "El servidor rechazó el movimiento. Revisa el monto, la fecha y la categoría.",
      forbidden: "No tienes permiso para cambiar los movimientos (403).",
      not_found: "Ese movimiento ya no existe. Recarga la página.",
      typeRequired: "Elige un tipo.",
      sourceRequired: "Elige una cuenta de origen.",
      destinationRequired: "Elige una cuenta de destino.",
      sameAccount: "Elige dos cuentas distintas.",
      dateRequired: "Elige una fecha.",
      fallback: "No se pudo guardar el movimiento. Inténtalo de nuevo.",
    },
  },
  budgets: {
    title: "Presupuestos",
    description:
      "Define límites de gasto mensuales por categoría. Lo gastado y lo restante salen de los gastos que registras.",
    forbidden: "No tienes permiso para ver los presupuestos (403).",
    loadFailed:
      "No se pudieron cargar tus presupuestos. Inténtalo de nuevo más tarde.",
    loadFailedTitle: "No se pudieron cargar tus presupuestos",
    needCategory: "Necesitas al menos una categoría antes de crear presupuestos.",
    newHeading: "Nuevo presupuesto",
    editHeading: "Editar presupuesto",
    month: "Mes",
    monthHint:
      "Mes calendario (AAAA-MM). Los presupuestos no se acumulan de un mes a otro.",
    derivedNote:
      "Lo gastado y lo restante se calculan con los gastos activos de esa categoría y ese mes. Los ingresos y las transferencias no cuentan.",
    add: "Agregar presupuesto",
    listHeading: "Tus presupuestos",
    emptyTitle: (month: string) => `No hay presupuestos en ${month}`,
    emptyDescription:
      "Crea uno con el formulario de arriba para seguir los gastos de una categoría, o cambia de mes.",
    itemLabel: (category: string, month: string) => `${category} en ${month}`,
    budget: "Presupuesto",
    spent: "Gastado",
    remaining: "Restante",
    editLabel: (item: string) => `Editar el presupuesto de ${item}`,
    deleteLabel: (item: string) => `Eliminar el presupuesto de ${item}`,
    confirmDelete: (item: string) =>
      `¿Eliminar el presupuesto de ${item}? Los movimientos registrados no cambiarán.`,
    keep: "Conservar presupuesto",
    errors: {
      duplicate_budget: "Ya existe un presupuesto para esta categoría y este mes.",
      invalid_budget: "Revisa la categoría, el mes y el monto.",
      forbidden: "No tienes permiso para cambiar los presupuestos (403).",
      not_found: "Ese presupuesto ya no existe. Recarga la página.",
      monthRequired: "Elige un mes.",
      monthFormat: "Usa un mes con el formato AAAA-MM.",
      fallback: "No se pudo guardar el presupuesto. Inténtalo de nuevo.",
    },
  },
  recurring: {
    title: "Movimientos recurrentes",
    description:
      "Define plantillas mensuales de ingresos y gastos, y genera los movimientos pendientes hasta hoy. Solo tú puedes verlas y cambiarlas.",
    forbidden: "No tienes permiso para ver los movimientos recurrentes (403).",
    loadFailed:
      "No se pudieron cargar tus movimientos recurrentes. Inténtalo de nuevo más tarde.",
    loadFailedTitle: "No se pudieron cargar tus movimientos recurrentes",
    needCategory:
      "Necesitas al menos una categoría antes de crear movimientos recurrentes.",
    needAccount:
      "Necesitas al menos una cuenta antes de crear movimientos recurrentes.",
    generate: "Generar movimientos pendientes",
    generating: "Generando…",
    generateNote:
      "Crea los movimientos mensuales que falten hasta hoy para tus plantillas activas. Los que ya se generaron no se duplican.",
    generated: (count: number | null) =>
      count === null
        ? "Generación completada."
        : count === 0
          ? "No había movimientos pendientes."
          : count === 1
            ? "Se generó 1 movimiento."
            : `Se generaron ${count} movimientos.`,
    newHeading: "Nuevo movimiento recurrente",
    editHeading: "Editar movimiento recurrente",
    typeLocked:
      "El tipo de la plantilla no se puede cambiar. Para usar otro, desactívala y crea una nueva.",
    startDate: "Fecha de inicio",
    startDateLocked:
      "La fecha de inicio no se puede cambiar: define el día de cada mes.",
    startDateHint:
      "Primer movimiento mensual (AAAA-MM-DD). Si un mes no tiene ese día, se usa el último.",
    endDate: "Fecha de fin (opcional)",
    endDateHint: "Opcional. Después de esta fecha no se generan movimientos.",
    add: "Agregar movimiento recurrente",
    listHeading: "Tus movimientos recurrentes",
    emptyTitle: "Aún no hay movimientos recurrentes",
    emptyDescription:
      "Crea una plantilla mensual arriba y luego usa Generar movimientos pendientes para registrarlos hasta hoy.",
    itemLabel: (type: string, category: string, date: string) =>
      `${type} de ${category} desde el ${date}`,
    schedule: (start: string, end: string | null) =>
      `Mensual · Desde el ${start} · ${end ? `Hasta el ${end}` : "Sin fecha de fin"}`,
    deactivate: "Desactivar",
    deactivating: "Desactivando…",
    deactivateLabel: (item: string) => `Desactivar ${item}`,
    confirmDeactivate:
      "¿Desactivar esta plantilla? Dejará de generar movimientos. Los que ya se generaron se conservan.",
    confirmDeactivateButton: "Sí, desactivar",
    keep: "Conservar plantilla",
    errors: {
      invalid_recurring:
        "El servidor rechazó el movimiento recurrente. Revisa la categoría, la cuenta, el monto y las fechas.",
      forbidden:
        "No tienes permiso para cambiar los movimientos recurrentes (403).",
      not_found: "Ese movimiento recurrente ya no existe. Recarga la página.",
      typeRequired: "Elige ingreso o gasto.",
      startDateRequired: "Elige una fecha de inicio.",
      endBeforeStart:
        "La fecha de fin debe ser igual o posterior a la de inicio.",
      fallback:
        "No se pudo guardar el movimiento recurrente. Inténtalo de nuevo.",
    },
  },
  chat: {
    title: "Asistente",
    description:
      "Pregunta por tus finanzas o pide registrar un ingreso o un gasto. La conversación se pierde al salir de esta pantalla.",
    conversation: "Conversación",
    you: "Tú:",
    assistant: "Asistente:",
    thinking: "Pensando…",
    thinkingNote: "Puede tardar varios segundos.",
    status: {
      pending: "Por confirmar",
      confirming: "Por confirmar",
      confirmed: "Confirmado",
      expired: "Propuesta vencida",
      error: "Sin confirmar",
    },
    pendingNote: (time: string) =>
      `Aún no se ha registrado · Vence a las ${time}`,
    confirmingNote: "Registrando…",
    confirmedNote: "✓ Registrado en tus movimientos.",
    alreadyConfirmedNote:
      "✓ Ya estaba confirmado: está en tus movimientos y no se duplicó.",
    expiredNote:
      "Venció sin registrarse. Pídele al asistente que la proponga otra vez.",
    proposal: (summary: string) => `Propuesta: ${summary}`,
    descriptionLabel: "Descripción",
    noDescription: "Sin descripción",
    unresolvedNames:
      "No se puede confirmar porque no se pudo identificar la categoría o la cuenta. Descártala y vuelve a pedirla.",
    unknownAction:
      "Esta pantalla no reconoce la acción propuesta, así que no se puede confirmar. Estos son los datos recibidos.",
    confirmFailed: "No se pudo confirmar. Inténtalo de nuevo.",
    confirm: "Confirmar",
    confirming: "Confirmando…",
    retry: "Reintentar",
    discard: "Descartar",
    welcomeTitle: "Pregunta por tu dinero.",
    welcomeNote: "Tú decides qué se guarda.",
    suggestions: [
      "¿En qué gasté más este mes?",
      "¿Cuánto tengo en cada cuenta?",
      "¿Cómo van mis presupuestos?",
      "Registra un gasto de 20.000 en efectivo",
    ],
    inputLabel: "Mensaje para el asistente",
    placeholder: "Pregunta o pide un registro…",
    send: "Enviar",
    disclaimer:
      "El asistente puede equivocarse. Nada se registra sin tu confirmación.",
    errors: {
      invalid_request:
        "El servidor rechazó el mensaje. Escríbelo de otra forma o recarga la página para empezar otra conversación.",
      invalid_reply:
        "El asistente dio una respuesta que no se pudo interpretar. Inténtalo de nuevo.",
      assistant_unavailable:
        "El asistente no está disponible. Comprueba que el modelo local esté encendido.",
      assistant_timeout:
        "El asistente tardó demasiado y no propuso nada. Inténtalo de nuevo o haz una pregunta más corta.",
      forbidden: "No tienes permiso para usar el asistente (403).",
      fallback: "No se pudo obtener una respuesta. Inténtalo de nuevo.",
    },
    actionErrors: {
      not_found:
        "Esta propuesta ya no existe. Pídele al asistente que la proponga otra vez.",
      invalid_action:
        "No se registró: los datos ya no son válidos (por ejemplo, se eliminó la categoría o la cuenta). Pide una propuesta nueva.",
      forbidden: "No tienes permiso para confirmar esta propuesta (403).",
      uncertain:
        "No se sabe si se registró. Reintenta: si ya estaba registrado, no se duplica.",
    },
  },
};

export type Messages = typeof es;
