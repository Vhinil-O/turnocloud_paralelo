import { Request, Response, NextFunction } from 'express';

/**
 * Obtiene las claves de acceso configuradas por entorno (con valores por defecto para desarrollo).
 */
export function getAuthKeys(): { operatorKey: string; adminKey: string } {
  return {
    operatorKey: process.env.OPERATOR_ACCESS_KEY || '1234',
    adminKey: process.env.ADMIN_MASTER_KEY || 'ADMIN-2026'
  };
}

/**
 * Protege los endpoints críticos de ventanilla validando el encabezado `x-operator-key`.
 */
export function requireOperatorAuth(req: Request, res: Response, next: NextFunction): void {
  const providedKey = req.header('x-operator-key')?.trim();
  const { operatorKey, adminKey } = getAuthKeys();

  if (!providedKey || (providedKey !== operatorKey && providedKey !== adminKey)) {
    res.status(401).json({ error: 'No autorizado. Clave de acceso inválida o ausente.' });
    return;
  }

  next();
}
