import { Router } from 'express';
import {
  createTicket,
  listTickets,
  callNextTicket,
  updateTicketStatus
} from '../controllers/tickets.controller';
import { requireOperatorAuth } from '../middlewares/auth.middleware';

const router = Router();

router.get('/', listTickets);
router.post('/', createTicket);
router.post('/next', requireOperatorAuth, callNextTicket);
router.patch('/:id/status', requireOperatorAuth, updateTicketStatus);

export default router;