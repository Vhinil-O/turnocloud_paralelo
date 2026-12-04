<script setup lang="ts">
import { ref, onMounted } from 'vue';
import type { AuthRole, AuthSession, LoginCredentialsDTO, Operator } from '@turnocloud/shared';

interface FetchErrorShape {
  statusCode?: number;
  status?: number;
  data?: { error?: string };
}

const config = useRuntimeConfig();
const apiBase = config.public.apiBase;

const { isAuthenticated, setSession } = useOperatorAuth();

const mode = ref<AuthRole>('operador');
const operators = ref<Operator[]>([]);
const selectedOperatorId = ref<number | null>(null);
const accessCode = ref<string>('');

const loadingOperators = ref<boolean>(true);
const submitting = ref<boolean>(false);
const errorMsg = ref<string>('');

const fetchOperators = async () => {
  loadingOperators.value = true;
  try {
    const data = await $fetch<Operator[]>(`${apiBase}/api/operators`);
    operators.value = data;
    if (data.length > 0 && selectedOperatorId.value === null) {
      selectedOperatorId.value = Number(data[0]!.id);
    }
  } catch (err) {
    console.error('Error al cargar operadores:', err);
    errorMsg.value = 'No se pudo conectar con la API para cargar las ventanillas.';
  } finally {
    loadingOperators.value = false;
  }
};

const switchMode = (newMode: AuthRole) => {
  mode.value = newMode;
  accessCode.value = '';
  errorMsg.value = '';
};

const handleLogin = async () => {
  errorMsg.value = '';

  if (mode.value === 'operador' && selectedOperatorId.value === null) {
    errorMsg.value = 'Selecciona una ventanilla antes de continuar.';
    return;
  }

  if (!accessCode.value.trim()) {
    errorMsg.value = 'Ingresa el código de acceso.';
    return;
  }

  const payload: LoginCredentialsDTO = {
    mode: mode.value,
    access_code: accessCode.value.trim(),
    ...(mode.value === 'operador' && selectedOperatorId.value !== null
      ? { operator_id: Number(selectedOperatorId.value) }
      : {})
  };

  submitting.value = true;
  try {
    const authData = await $fetch<AuthSession>(`${apiBase}/api/auth/login`, {
      method: 'POST',
      body: payload
    });

    setSession(authData);
    await navigateTo('/operador');
  } catch (err: unknown) {
    const fetchErr = err as FetchErrorShape;
    errorMsg.value =
      fetchErr.data?.error || 'Credenciales inválidas o sin conexión con el servidor.';
  } finally {
    submitting.value = false;
  }
};

onMounted(async () => {
  if (isAuthenticated.value) {
    await navigateTo('/operador');
    return;
  }
  await fetchOperators();
});
</script>

<template>
  <section class="login-wrapper">
    <div class="card login-card">
      <div class="login-header">
        <span class="access-badge">Acceso Restringido</span>
        <h2 class="section-title">Panel de Atención</h2>
        <p class="section-subtitle">
          Inicia sesión con tu ventanilla asignada o con la clave maestra de administración.
        </p>
      </div>

      <div class="mode-tabs" role="tablist">
        <button
          type="button"
          class="mode-tab"
          :class="{ active: mode === 'operador' }"
          @click="switchMode('operador')"
        >
          Ventanilla (Operador)
        </button>
        <button
          type="button"
          class="mode-tab"
          :class="{ active: mode === 'admin' }"
          @click="switchMode('admin')"
        >
          Clave Maestra (Admin)
        </button>
      </div>

      <form class="login-form" @submit.prevent="handleLogin">
        <div v-if="mode === 'operador'" class="form-group">
          <label for="loginOperatorSelect" class="form-label">Ventanilla / Asesor</label>
          <select
            id="loginOperatorSelect"
            v-model.number="selectedOperatorId"
            class="form-input"
            :disabled="loadingOperators || operators.length === 0"
            required
          >
            <option v-if="operators.length === 0" :value="null">
              {{ loadingOperators ? 'Cargando ventanillas...' : 'Sin ventanillas activas' }}
            </option>
            <option v-for="op in operators" :key="op.id" :value="Number(op.id)">
              {{ op.window_number }} — {{ op.name }}
            </option>
          </select>
        </div>

        <div class="form-group">
          <label for="accessCodeInput" class="form-label">
            {{ mode === 'operador' ? 'PIN de acceso de ventanilla' : 'Clave maestra de administrador' }}
          </label>
          <input
            id="accessCodeInput"
            v-model="accessCode"
            type="password"
            class="form-input"
            :placeholder="mode === 'operador' ? 'Ingresa el PIN de operador' : 'Ingresa la clave maestra'"
            autocomplete="current-password"
            required
          />
        </div>

        <div v-if="errorMsg" class="alert-error">
          {{ errorMsg }}
        </div>

        <button
          type="submit"
          class="btn-primary btn-full"
          :disabled="submitting || (mode === 'operador' && loadingOperators)"
        >
          {{ submitting ? 'Verificando...' : 'Ingresar al Panel' }}
        </button>
      </form>

      <div class="login-footer">
        <NuxtLink to="/" class="back-link">← Volver a Solicitar Turno</NuxtLink>
      </div>
    </div>
  </section>
</template>

<style scoped>
.login-wrapper {
  max-width: 460px;
  margin: 2rem auto;
}

.card {
  background: #ffffff;
  border-radius: 12px;
  padding: 2rem;
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.08);
}

.login-header {
  text-align: center;
  margin-bottom: 1.5rem;
}

.access-badge {
  display: inline-block;
  background-color: #eff6ff;
  color: #1d4ed8;
  font-size: 0.78rem;
  font-weight: 700;
  padding: 0.25rem 0.7rem;
  border-radius: 999px;
  margin-bottom: 0.6rem;
}

.section-title {
  font-size: 1.5rem;
  font-weight: 700;
  color: #0f172a;
  margin-bottom: 0.35rem;
}

.section-subtitle {
  color: #64748b;
  font-size: 0.92rem;
}

.mode-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
  background-color: #f1f5f9;
  padding: 0.35rem;
  border-radius: 10px;
  margin-bottom: 1.5rem;
}

.mode-tab {
  border: none;
  background: transparent;
  color: #475569;
  font-weight: 600;
  font-size: 0.88rem;
  padding: 0.6rem 0.75rem;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.2s;
}

.mode-tab.active {
  background-color: #ffffff;
  color: #0f172a;
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.1);
}

.form-group {
  margin-bottom: 1.25rem;
}

.form-label {
  display: block;
  font-weight: 600;
  font-size: 0.92rem;
  color: #1e293b;
  margin-bottom: 0.45rem;
}

.form-input {
  width: 100%;
  padding: 0.75rem 1rem;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  font-size: 0.98rem;
  background-color: #ffffff;
  color: #0f172a;
}

.form-input:focus {
  outline: none;
  border-color: #2563eb;
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.15);
}

.alert-error {
  background-color: #fef2f2;
  border: 1px solid #fecaca;
  color: #b91c1c;
  padding: 0.8rem 1rem;
  border-radius: 8px;
  font-size: 0.9rem;
  margin-bottom: 1rem;
}

.btn-primary {
  background-color: #2563eb;
  color: #ffffff;
  font-weight: 600;
  padding: 0.85rem 1.5rem;
  border: none;
  border-radius: 8px;
  font-size: 1rem;
  cursor: pointer;
  transition: background-color 0.2s, opacity 0.2s;
}

.btn-primary:hover:not(:disabled) {
  background-color: #1d4ed8;
}

.btn-primary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn-full {
  width: 100%;
}

.login-footer {
  margin-top: 1.5rem;
  padding-top: 1rem;
  border-top: 1px solid #e2e8f0;
  text-align: center;
}

.back-link {
  color: #475569;
  font-size: 0.9rem;
  font-weight: 600;
  text-decoration: none;
}

.back-link:hover {
  color: #2563eb;
}
</style>
