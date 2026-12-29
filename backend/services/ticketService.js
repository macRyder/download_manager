const { randomBytes } = require('crypto');

/**
 * Short-lived, single-use tickets for the event stream. EventSource cannot send
 * an Authorization header, and an access token in the URL ends up in web server
 * logs. A ticket in a log is worthless: it is already used or expired.
 */
class TicketService {
  constructor(ttlMs = 30000) {
    this.ttlMs = ttlMs;
    this.tickets = new Map(); // ticket -> expiry time
  }

  issue() {
    const now = Date.now();
    for (const [ticket, expiresAt] of this.tickets) {
      if (expiresAt <= now) this.tickets.delete(ticket);
    }
    const ticket = randomBytes(32).toString('base64url');
    this.tickets.set(ticket, now + this.ttlMs);
    return ticket;
  }

  /** True once for a valid ticket, false for anything else. */
  redeem(ticket) {
    const expiresAt = this.tickets.get(ticket);
    this.tickets.delete(ticket);
    return expiresAt !== undefined && expiresAt > Date.now();
  }
}

module.exports = TicketService;
