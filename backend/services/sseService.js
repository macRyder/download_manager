class SSEService {
  constructor(logger) {
    this.clients = new Set();
    this.logger = logger;
    this._clientIdCounter = 0;
    // Lets clients notice a connection that died without closing
    this._heartbeat = setInterval(() => this.broadcast({ type: 'heartbeat' }), 20000);
    this._heartbeat.unref();
  }

  addClient(req, res) {
    const clientId = ++this._clientIdCounter;
    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress;

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });

    // Send a heartbeat immediately so the client knows the connection is alive
    res.write(':\n\n');

    res._sseClientId = clientId;
    res._sessionKey = req.sessionKey;
    // Reconnecting checks the session again, so a stream cannot outlive it for long
    const maxAge = setTimeout(() => res.end(), 60 * 60 * 1000);
    maxAge.unref();
    this.clients.add(res);

    this.logger.sse('client_connected', {
      clientId,
      clientIp,
      totalClients: this.clients.size,
    });

    req.on('close', () => {
      clearTimeout(maxAge);
      this.clients.delete(res);
      this.logger.sse('client_disconnected', {
        clientId,
        clientIp,
        totalClients: this.clients.size,
      });
    });
  }

  broadcast(data) {
    const payload = `data: ${JSON.stringify(data)}\n\n`;
    const clientCount = this.clients.size;

    // Progress and heartbeats arrive constantly and would flood the log
    if (!['download_progress', 'heartbeat'].includes(data.type)) {
      this.logger.sse('broadcast', {
        type: data.type,
        id: data.id || data.download?.id || null,
        clients: clientCount,
      });
    }

    let failures = 0;
    for (const client of this.clients) {
      try {
        client.write(payload);
      } catch (err) {
        failures++;
        this.logger.sseError('broadcast_write_failed', {
          clientId: client._sseClientId,
          error: err.message,
        });
      }
    }

    if (failures > 0) {
      this.logger.sseError('broadcast_partial_failure', {
        type: data.type,
        failures,
        totalClients: clientCount,
      });
    }
  }

  broadcastDownloadStarted(download) {
    this.broadcast({ type: 'download_started', download });
  }

  broadcastDownloadProgress({ id, name, filename, progress, speed, eta, downloaded, total }) {
    this.broadcast({
      type: 'download_progress', id, name, filename, progress, speed, eta, downloaded, total,
    });
  }

  broadcastDownloadComplete(download) {
    this.broadcast({
      type: 'download_complete',
      id: download.id,
      status: download.status,
      error: download.error || null,
      download,
    });
  }

  broadcastDownloadCancelled(id) {
    this.broadcast({ type: 'download_cancelled', id });
  }

  /** Disconnect the pages of a session that was signed out. */
  closeSession(sessionKey) {
    for (const client of this.clients) {
      if (client._sessionKey === sessionKey) client.end();
    }
  }

  getClientCount() {
    return this.clients.size;
  }
}

module.exports = SSEService;
