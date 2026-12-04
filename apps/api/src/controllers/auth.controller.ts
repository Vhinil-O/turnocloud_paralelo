import { Request, Response } from 'express';
import { AuthSession, LoginCredentialsDTO } from '@turnocloud/shared';
import { OperatorsService } from '../services/operators.service';
import { getAuthKeys } from '../middlewares/auth.middleware';

const operatorsService = new OperatorsService();

export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const body = req.body as Partial<LoginCredentialsDTO>;
    const mode = body.mode;
    const accessCode = typeof body.access_code === 'string' ? body.access_code.trim() : '';

    if (mode !== 'operador' && mode !== 'admin') {
      res.status(400).json({ error: 'El modo de autenticación debe ser "operador" o "admin".' });
      return;
    }

    if (!accessCode) {
      res.status(400).json({ error: 'La clave de acceso es obligatoria.' });
      return;
    }

    const { operatorKey, adminKey } = getAuthKeys();

    if (mode === 'operador') {
      if (body.operator_id === undefined || isNaN(Number(body.operator_id))) {
        res.status(400).json({ error: 'Debes seleccionar una ventanilla válida.' });
        return;
      }

      if (accessCode !== operatorKey && accessCode !== adminKey) {
        res.status(401).json({ error: 'PIN de acceso de ventanilla incorrecto.' });
        return;
      }

      const operator = await operatorsService.getById(Number(body.operator_id));
      if (!operator) {
        res.status(404).json({ error: 'La ventanilla seleccionada no existe o está inactiva.' });
        return;
      }

      const session: AuthSession = {
        role: 'operador',
        operator_id: operator.id,
        operator_name: operator.name,
        window_number: operator.window_number,
        token: accessCode,
        authenticated_at: new Date().toISOString()
      };

      res.status(200).json(session);
      return;
    }

    if (accessCode !== adminKey) {
      res.status(401).json({ error: 'Clave maestra de administrador incorrecta.' });
      return;
    }

    const session: AuthSession = {
      role: 'admin',
      operator_id: null,
      operator_name: 'Administrador',
      window_number: null,
      token: accessCode,
      authenticated_at: new Date().toISOString()
    };

    res.status(200).json(session);
  } catch (error) {
    console.error('Error al iniciar sesión:', error);
    res.status(500).json({ error: 'Error interno al validar credenciales.' });
  }
};
