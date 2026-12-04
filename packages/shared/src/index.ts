export type TicketStatus = 'pendiente' | 'en_atencion' | 'atendido' | 'cancelado';

export interface Service {
  id: number;
  code: string;
  name: string;
  description: string | null;
  active: boolean;
  created_at: string;
}

export interface CreateServiceDTO {
  code: string;
  name: string;
  description?: string;
}

export interface Operator {
  id: number;
  name: string;
  window_number: string;
  active: boolean;
  created_at: string;
}

export interface Ticket {
  id: number;
  ticket_number: string;
  service_id: number;
  operator_id: number | null;
  requester_name: string;
  status: TicketStatus;
  created_at: string;
  called_at: string | null;
  finished_at: string | null;
}

export interface TicketLog {
  id: number;
  ticket_id: number;
  previous_status: TicketStatus | null;
  new_status: TicketStatus;
  operator_id: number | null;
  notes: string | null;
  created_at: string;
}

export interface CreateTicketDTO {
  service_id: number;
  requester_name: string;
}

export interface TicketWithService extends Ticket {
  service_code: string;
  service_name: string;
}

export interface CallNextTicketDTO {
  operator_id: number;
  service_id?: number;
}

export interface UpdateTicketStatusDTO {
  status: 'atendido' | 'cancelado';
  operator_id?: number;
  notes?: string;
}

export type AuthRole = 'operador' | 'admin';

export interface LoginCredentialsDTO {
  mode: AuthRole;
  operator_id?: number;
  access_code: string;
}

export interface AuthSession {
  role: AuthRole;
  operator_id: number | null;
  operator_name: string;
  window_number: string | null;
  token: string;
  authenticated_at: string;
}