<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import type { Operator, TicketStatus, TicketWithService } from '@turnocloud/shared';

definePageMeta({
  middleware: ['auth']
});

type StatusFilter = 'todos' | TicketStatus;

interface FetchErrorShape {
  statusCode?: number;
  status?: number;
  response?: { status?: number };
  data?: { error?: string };
}

type CallNextResponse = TicketWithService | { message: string; ticket: null };

const POLLING_INTERVAL_MS = 4000;

const STATUS_LABELS: Record<TicketStatus, string> = {
  pendiente: 'Pendiente',
  en_atencion: 'En Atención',
  atendido: 'Atendido',
  cancelado: 'Cancelado'
};

const STATUS_BADGE_CLASSES: Record<TicketStatus, string> = {
  pendiente: 'badge-pending',
  en_atencion: 'badge-active',
  atendido: 'badge-done',
  cancelado: 'badge-cancelled'
};

const FILTER_OPTIONS: ReadonlyArray<{ value: StatusFilter; label: string }> = [
  { value: 'todos', label: 'Todos' },
  { value: 'pendiente', label: 'Pendientes' },
  { value: 'en_atencion', label: 'En Atención' },
  { value: 'atendido', label: 'Atendidos' },
  { value: 'cancelado', label: 'Cancelados' }
];

const config = useRuntimeConfig();
const apiBase = config.public.apiBase;

const { session, sessionLabel, clearSession, logout } = useOperatorAuth();

const operators = ref<Operator[]>([]);
const selectedOperatorId = ref<number | null>(null);
const tickets = ref<TicketWithService[]>([]);

const loadingOperators = ref<boolean>(true);
const loadingTickets = ref<boolean>(true);
const connectionError = ref<string>('');
const lastUpdated = ref<string>('');

const actionLoading = ref<boolean>(false);
const actionError = ref<string>('');
const actionMessage = ref<string>('');
const statusFilter = ref<StatusFilter>('todos');

let pollingTimer: ReturnType<typeof setInterval> | null = null;

const isOperatorRole = computed<boolean>(
  () => session.value?.role === 'operador' && session.value.operator_id !== null
);

// Regla crítica: localizar el turno activo por ID de operador, nunca por índice de arreglo
const activeTicket = computed<TicketWithService | null>(() => {
  if (selectedOperatorId.value === null) return null;
  return (
    tickets.value.find(
      (t) =>
        t.status === 'en_atencion' &&
        Number(t.operator_id) === Number(selectedOperatorId.value)
    ) ?? null
  );
});

const selectedOperator = computed<Operator | null>(() => {
  if (selectedOperatorId.value === null) return null;
  return (
    operators.value.find((op) => Number(op.id) === Number(selectedOperatorId.value)) ?? null
  );
});

const pendingCount = computed<number>(
  () => tickets.value.filter((t) => t.status === 'pendiente').length
);

const inAttentionCount = computed<number>(
  () => tickets.value.filter((t) => t.status === 'en_atencion').length
);

const attendedCount = computed<number>(
  () => tickets.value.filter((t) => t.status === 'atendido').length
);

const cancelledCount = computed<number>(
  () => tickets.value.filter((t) => t.status === 'cancelado').length
);

const filterCounts = computed<Record<StatusFilter, number>>(() => ({
  todos: tickets.value.length,
  pendiente: pendingCount.value,
  en_atencion: inAttentionCount.value,
  atendido: attendedCount.value,
  cancelado: cancelledCount.value
}));

const filteredTickets = computed<TicketWithService[]>(() => {
  const list =
    statusFilter.value === 'todos'
      ? tickets.value
      : tickets.value.filter((t) => t.status === statusFilter.value);

  return [...list].sort((a, b) => Number(b.id) - Number(a.id));
});

const canCallNext = computed<boolean>(
  () =>
    selectedOperatorId.value !== null &&
    activeTicket.value === null &&
    pendingCount.value > 0 &&
    !actionLoading.value
);

const getOperatorLabel = (operatorId: number | null): string => {
  if (operatorId === null) return '—';
  const found = operators.value.find((op) => Number(op.id) === Number(operatorId));
  return found ? found.window_number : `Ventanilla #${operatorId}`;
};

const formatTime = (isoDate: string | null): string => {
  if (!isoDate) return '—';
  return new Date(isoDate).toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
};

const getAuthHeaders = (): Record<string, string> => ({
  'x-operator-key': session.value?.token ?? ''
});

const fetchOperators = async () => {
  loadingOperators.value = true;
  try {
    const data = await $fetch<Operator[]>(`${apiBase}/api/operators`);
    operators.value = data;
    const assignedOperatorId = session.value?.operator_id ?? null;
    if (isOperatorRole.value && assignedOperatorId !== null) {
      selectedOperatorId.value = Number(assignedOperatorId);
    } else if (data.length > 0 && selectedOperatorId.value === null) {
      selectedOperatorId.value = Number(data[0]!.id);
    }
  } catch (err) {
    console.error('Error al cargar operadores:', err);
    connectionError.value = 'No se pudo cargar la lista de ventanillas activas.';
  } finally {
    loadingOperators.value = false;
  }
};

const fetchTickets = async () => {
  try {
    const data = await $fetch<TicketWithService[]>(`${apiBase}/api/tickets`);
    tickets.value = data;
    connectionError.value = '';
    lastUpdated.value = new Date().toLocaleTimeString('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  } catch (err) {
    console.error('Error al sincronizar cola de turnos:', err);
    connectionError.value = 'Sin conexión con el servidor. Reintentando automáticamente...';
  } finally {
    loadingTickets.value = false;
  }
};

const handleCallNext = async () => {
  if (selectedOperatorId.value === null || activeTicket.value !== null || actionLoading.value) {
    return;
  }

  actionLoading.value = true;
  actionError.value = '';
  actionMessage.value = '';

  try {
    const response = await $fetch<CallNextResponse>(`${apiBase}/api/tickets/next`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: {
        operator_id: Number(selectedOperatorId.value)
      }
    });

    if ('id' in response) {
      actionMessage.value = `Turno ${response.ticket_number} asignado a ${getOperatorLabel(Number(selectedOperatorId.value))}.`;
    } else {
      actionMessage.value = response.message || 'No hay turnos pendientes en la fila.';
    }

    await fetchTickets();
  } catch (err: unknown) {
    const fetchErr = err as FetchErrorShape;
    const status = fetchErr.statusCode ?? fetchErr.status ?? fetchErr.response?.status;

    if (status === 401) {
      clearSession();
      await navigateTo('/login');
      return;
    }

    if (status === 409) {
      actionError.value =
        fetchErr.data?.error ||
        'Esta ventanilla ya tiene un turno en atención. Finalízalo antes de llamar al siguiente.';
    } else {
      actionError.value =
        fetchErr.data?.error || 'No se pudo llamar al siguiente turno. Intenta nuevamente.';
    }

    await fetchTickets();
  } finally {
    actionLoading.value = false;
  }
};

const handleUpdateStatus = async (newStatus: 'atendido' | 'cancelado') => {
  if (!activeTicket.value || selectedOperatorId.value === null || actionLoading.value) {
    return;
  }

  const targetTicketId = Number(activeTicket.value.id);
  const targetTicketNumber = activeTicket.value.ticket_number;

  actionLoading.value = true;
  actionError.value = '';
  actionMessage.value = '';

  try {
    await $fetch<TicketWithService>(`${apiBase}/api/tickets/${targetTicketId}/status`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: {
        status: newStatus,
        operator_id: Number(selectedOperatorId.value)
      }
    });

    actionMessage.value =
      newStatus === 'atendido'
        ? `Turno ${targetTicketNumber} marcado como atendido.`
        : `Turno ${targetTicketNumber} cancelado.`;

    await fetchTickets();
  } catch (err: unknown) {
    const fetchErr = err as FetchErrorShape;
    const status = fetchErr.statusCode ?? fetchErr.status ?? fetchErr.response?.status;

    if (status === 401) {
      clearSession();
      await navigateTo('/login');
      return;
    }

    actionError.value =
      fetchErr.data?.error || 'No se pudo actualizar el estado del turno. Intenta nuevamente.';
    await fetchTickets();
  } finally {
    actionLoading.value = false;
  }
};

onMounted(() => {
  const assignedOperatorId = session.value?.operator_id ?? null;
  if (isOperatorRole.value && assignedOperatorId !== null) {
    selectedOperatorId.value = Number(assignedOperatorId);
  }
  fetchOperators();
  fetchTickets();
  pollingTimer = setInterval(fetchTickets, POLLING_INTERVAL_MS);
});

onUnmounted(() => {
  if (pollingTimer) {
    clearInterval(pollingTimer);
    pollingTimer = null;
  }
});
</script>

<template>
  <section class="operator-page">
    <header class="page-header">
      <div>
        <h2 class="section-title">Panel de Atención del Operador</h2>
        <p class="section-subtitle">
          Gestiona el llamado de turnos por ventanilla y consulta las métricas en tiempo real.
        </p>
      </div>

      <div class="header-controls">
        <div v-if="sessionLabel" class="session-badge">
          Sesión: {{ sessionLabel }}
        </div>

        <div v-if="lastUpdated" class="sync-badge">
          Sincronizado: {{ lastUpdated }}
        </div>

        <div class="operator-selector">
          <label for="operatorSelect" class="selector-label">Ventanilla activa:</label>
          <select
            id="operatorSelect"
            v-model.number="selectedOperatorId"
            class="selector-input"
            :disabled="loadingOperators || operators.length === 0 || isOperatorRole"
          >
            <option v-if="operators.length === 0" :value="null">
              {{ loadingOperators ? 'Cargando ventanillas...' : 'Sin ventanillas activas' }}
            </option>
            <option v-for="op in operators" :key="op.id" :value="Number(op.id)">
              {{ op.window_number }} — {{ op.name }}
            </option>
          </select>
        </div>

        <button type="button" class="btn-logout" @click="logout">
          Cerrar Sesión
        </button>
      </div>
    </header>

    <div v-if="connectionError" class="alert-warning">
      {{ connectionError }}
    </div>

    <div v-if="actionError" class="alert-error">
      {{ actionError }}
    </div>

    <div v-if="actionMessage" class="alert-success">
      {{ actionMessage }}
    </div>

    <!-- Zona principal de atención -->
    <div class="card attention-card">
      <div class="attention-top">
        <div>
          <span class="window-pill">
            {{ selectedOperator ? `${selectedOperator.window_number} · ${selectedOperator.name}` : 'Selecciona una ventanilla' }}
          </span>
          <h3 class="card-heading">Control de Ventanilla</h3>
        </div>

        <button
          type="button"
          class="btn-primary btn-call"
          :disabled="!canCallNext"
          @click="handleCallNext"
        >
          {{ actionLoading ? 'Procesando...' : 'Llamar Siguiente' }}
        </button>
      </div>

      <div v-if="loadingTickets" class="state-box">
        Cargando estado actual de la cola...
      </div>

      <div v-else-if="activeTicket" class="active-ticket-box">
        <div class="active-ticket-info">
          <span class="active-badge">En Atención Actual</span>
          <div class="active-folio">{{ activeTicket.ticket_number }}</div>
          <p class="active-meta">
            <strong>Trámite:</strong> {{ activeTicket.service_name }} ({{ activeTicket.service_code }})
          </p>
          <p class="active-meta">
            <strong>Solicitante:</strong> {{ activeTicket.requester_name }}
          </p>
          <p class="active-meta">
            <strong>Llamado a las:</strong> {{ formatTime(activeTicket.called_at) }}
          </p>
        </div>

        <div class="active-actions">
          <button
            type="button"
            class="btn-success"
            :disabled="actionLoading"
            @click="handleUpdateStatus('atendido')"
          >
            Marcar Atendido
          </button>
          <button
            type="button"
            class="btn-danger"
            :disabled="actionLoading"
            @click="handleUpdateStatus('cancelado')"
          >
            Cancelar Turno
          </button>
        </div>
      </div>

      <div v-else class="idle-box">
        <p class="idle-title">Ventanilla libre</p>
        <p class="idle-subtitle">
          {{
            pendingCount > 0
              ? `Hay ${pendingCount} ${pendingCount === 1 ? 'turno pendiente' : 'turnos pendientes'} en espera. Presiona "Llamar Siguiente" para atender.`
              : 'No hay turnos pendientes en la fila en este momento.'
          }}
        </p>
      </div>
    </div>

    <!-- Tablero de métricas -->
    <div class="metrics-grid">
      <div class="metric-card metric-pending">
        <span class="metric-label">Pendientes</span>
        <strong class="metric-value">{{ pendingCount }}</strong>
      </div>
      <div class="metric-card metric-active">
        <span class="metric-label">En Atención</span>
        <strong class="metric-value">{{ inAttentionCount }}</strong>
      </div>
      <div class="metric-card metric-done">
        <span class="metric-label">Atendidos</span>
        <strong class="metric-value">{{ attendedCount }}</strong>
      </div>
      <div class="metric-card metric-cancelled">
        <span class="metric-label">Cancelados</span>
        <strong class="metric-value">{{ cancelledCount }}</strong>
      </div>
    </div>

    <!-- Historial general con filtrado rápido -->
    <div class="card history-card">
      <div class="history-header">
        <div>
          <h3 class="card-heading">Historial General de Turnos</h3>
          <p class="history-subtitle">Mostrando {{ filteredTickets.length }} registros</p>
        </div>

        <div class="filter-group">
          <button
            v-for="opt in FILTER_OPTIONS"
            :key="opt.value"
            type="button"
            class="filter-btn"
            :class="{ active: statusFilter === opt.value }"
            @click="statusFilter = opt.value"
          >
            {{ opt.label }} ({{ filterCounts[opt.value] }})
          </button>
        </div>
      </div>

      <div v-if="filteredTickets.length === 0" class="state-box">
        No hay turnos que coincidan con el filtro seleccionado.
      </div>

      <div v-else class="table-wrapper">
        <table class="history-table">
          <thead>
            <tr>
              <th>Folio</th>
              <th>Trámite</th>
              <th>Solicitante</th>
              <th>Estado</th>
              <th>Ventanilla</th>
              <th>Registro</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="ticket in filteredTickets" :key="ticket.id">
              <td class="folio-cell">{{ ticket.ticket_number }}</td>
              <td>
                <span class="service-code-pill">{{ ticket.service_code }}</span>
                {{ ticket.service_name }}
              </td>
              <td>{{ ticket.requester_name }}</td>
              <td>
                <span class="status-badge" :class="STATUS_BADGE_CLASSES[ticket.status]">
                  {{ STATUS_LABELS[ticket.status] }}
                </span>
              </td>
              <td>{{ getOperatorLabel(ticket.operator_id) }}</td>
              <td>{{ formatTime(ticket.created_at) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>

<style scoped>
.operator-page {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 1rem;
  flex-wrap: wrap;
}

.section-title {
  font-size: 1.5rem;
  font-weight: 700;
  color: #0f172a;
}

.section-subtitle {
  color: #64748b;
  font-size: 0.95rem;
}

.header-controls {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.session-badge {
  background-color: #dbeafe;
  color: #1e40af;
  font-size: 0.85rem;
  font-weight: 700;
  padding: 0.45rem 0.9rem;
  border-radius: 999px;
}

.sync-badge {
  background-color: #e2e8f0;
  color: #334155;
  font-size: 0.85rem;
  font-weight: 600;
  padding: 0.45rem 0.9rem;
  border-radius: 999px;
}

.operator-selector {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.selector-label {
  font-size: 0.9rem;
  font-weight: 600;
  color: #1e293b;
}

.selector-input {
  padding: 0.55rem 0.9rem;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background-color: #ffffff;
  font-size: 0.95rem;
  font-weight: 600;
  color: #0f172a;
}

.selector-input:focus {
  outline: none;
  border-color: #2563eb;
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.15);
}

.selector-input:disabled {
  background-color: #f1f5f9;
  color: #475569;
  cursor: not-allowed;
}

.btn-logout {
  background-color: #0f172a;
  color: #ffffff;
  border: none;
  padding: 0.58rem 1rem;
  border-radius: 8px;
  font-size: 0.88rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.2s;
}

.btn-logout:hover {
  background-color: #334155;
}

.alert-warning {
  background-color: #fffbeb;
  border: 1px solid #fde68a;
  color: #92400e;
  padding: 0.85rem 1rem;
  border-radius: 8px;
  font-weight: 500;
}

.alert-error {
  background-color: #fef2f2;
  border: 1px solid #fecaca;
  color: #b91c1c;
  padding: 0.85rem 1rem;
  border-radius: 8px;
  font-weight: 500;
}

.alert-success {
  background-color: #f0fdf4;
  border: 1px solid #bbf7d0;
  color: #166534;
  padding: 0.85rem 1rem;
  border-radius: 8px;
  font-weight: 500;
}

.card {
  background: #ffffff;
  border-radius: 12px;
  padding: 1.5rem;
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.08);
}

.attention-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  flex-wrap: wrap;
  padding-bottom: 1.25rem;
  border-bottom: 1px solid #e2e8f0;
  margin-bottom: 1.25rem;
}

.window-pill {
  display: inline-block;
  background-color: #eff6ff;
  color: #1d4ed8;
  font-size: 0.8rem;
  font-weight: 700;
  padding: 0.25rem 0.65rem;
  border-radius: 999px;
  margin-bottom: 0.4rem;
}

.card-heading {
  font-size: 1.15rem;
  font-weight: 700;
  color: #0f172a;
}

.btn-primary,
.btn-success,
.btn-danger {
  color: #ffffff;
  font-weight: 600;
  padding: 0.75rem 1.35rem;
  border: none;
  border-radius: 8px;
  font-size: 0.95rem;
  cursor: pointer;
  transition: background-color 0.2s, opacity 0.2s;
}

.btn-primary {
  background-color: #2563eb;
}

.btn-primary:hover:not(:disabled) {
  background-color: #1d4ed8;
}

.btn-success {
  background-color: #16a34a;
}

.btn-success:hover:not(:disabled) {
  background-color: #15803d;
}

.btn-danger {
  background-color: #dc2626;
}

.btn-danger:hover:not(:disabled) {
  background-color: #b91c1c;
}

.btn-primary:disabled,
.btn-success:disabled,
.btn-danger:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.active-ticket-box {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1.5rem;
  flex-wrap: wrap;
  background-color: #f0fdf4;
  border: 2px solid #86efac;
  border-radius: 10px;
  padding: 1.25rem 1.5rem;
}

.active-badge {
  display: inline-block;
  background-color: #16a34a;
  color: #ffffff;
  font-size: 0.78rem;
  font-weight: 700;
  padding: 0.25rem 0.7rem;
  border-radius: 999px;
  margin-bottom: 0.5rem;
}

.active-folio {
  font-size: 2.6rem;
  font-weight: 800;
  color: #15803d;
  line-height: 1.1;
  margin-bottom: 0.5rem;
}

.active-meta {
  font-size: 0.95rem;
  color: #1e293b;
}

.active-meta + .active-meta {
  margin-top: 0.2rem;
}

.active-actions {
  display: flex;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.idle-box {
  background-color: #f8fafc;
  border: 1px dashed #cbd5e1;
  border-radius: 10px;
  padding: 1.75rem;
  text-align: center;
}

.idle-title {
  font-size: 1.1rem;
  font-weight: 700;
  color: #334155;
  margin-bottom: 0.25rem;
}

.idle-subtitle {
  color: #64748b;
  font-size: 0.95rem;
}

.metrics-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 1rem;
}

.metric-card {
  background: #ffffff;
  border-radius: 12px;
  padding: 1.2rem 1.35rem;
  box-shadow: 0 4px 14px rgba(15, 23, 42, 0.06);
  border-left: 5px solid #cbd5e1;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.metric-pending {
  border-left-color: #d97706;
}

.metric-active {
  border-left-color: #2563eb;
}

.metric-done {
  border-left-color: #16a34a;
}

.metric-cancelled {
  border-left-color: #dc2626;
}

.metric-label {
  font-size: 0.85rem;
  font-weight: 600;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.metric-value {
  font-size: 2rem;
  font-weight: 800;
  color: #0f172a;
}

.history-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  flex-wrap: wrap;
  margin-bottom: 1rem;
}

.history-subtitle {
  font-size: 0.85rem;
  color: #64748b;
}

.filter-group {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.filter-btn {
  background-color: #f1f5f9;
  color: #334155;
  border: 1px solid #cbd5e1;
  padding: 0.4rem 0.85rem;
  border-radius: 999px;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}

.filter-btn:hover {
  background-color: #e2e8f0;
}

.filter-btn.active {
  background-color: #0f172a;
  color: #ffffff;
  border-color: #0f172a;
}

.state-box {
  text-align: center;
  padding: 2rem;
  color: #64748b;
}

.table-wrapper {
  overflow-x: auto;
}

.history-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.92rem;
}

.history-table th,
.history-table td {
  text-align: left;
  padding: 0.75rem 0.85rem;
  border-bottom: 1px solid #e2e8f0;
}

.history-table th {
  font-size: 0.8rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: #64748b;
  background-color: #f8fafc;
}

.folio-cell {
  font-weight: 800;
  color: #0f172a;
}

.service-code-pill {
  display: inline-block;
  background-color: #e2e8f0;
  color: #1e293b;
  font-size: 0.75rem;
  font-weight: 700;
  padding: 0.15rem 0.45rem;
  border-radius: 5px;
  margin-right: 0.35rem;
}

.status-badge {
  display: inline-block;
  font-size: 0.78rem;
  font-weight: 700;
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
}

.badge-pending {
  background-color: #fef3c7;
  color: #92400e;
}

.badge-active {
  background-color: #dbeafe;
  color: #1e40af;
}

.badge-done {
  background-color: #dcfce7;
  color: #166534;
}

.badge-cancelled {
  background-color: #fee2e2;
  color: #991b1b;
}
</style>
