const { PLAYERS, GAME_STATUS, ACTIONS, DECK_SIZE, MAX_HAND_SIZE } = require('./constants');

class GameRoom {
  constructor(roomId) {
    this.roomId = roomId;
    this.status = GAME_STATUS.WAITING;
    this.players = {};
    this.deck = [];
    this.discardPile = [];
    this.currentRound = 0;
    this.gameHistory = [];
    this.createdAt = new Date();
    this.initializeDeck();
  }

  initializeDeck() {
    this.deck = Array.from({ length: DECK_SIZE }, (_, index) => index + 1);
    for (let i = this.deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
    }
  }

  addPlayer(socketId, playerName) {
    const players = Object.values(this.players);
    if (players.length >= 4) return { success: false, message: 'Stanza piena' };
    if (this.status !== GAME_STATUS.WAITING) return { success: false, message: 'La partita è già iniziata' };
    const role = Object.values(PLAYERS)[players.length];
    this.players[socketId] = {
      socketId, name: playerName, role, hand: [], pendingCard: null,
      score: 0, isActive: true, joinedAt: new Date()
    };
    return { success: true, role, playerId: socketId };
  }

  removePlayer(socketId) {
    delete this.players[socketId];
    if (Object.keys(this.players).length === 0) {
      this.status = GAME_STATUS.WAITING;
      this.currentRound = 0;
      this.discardPile = [];
      this.initializeDeck();
    }
    return true;
  }

  drawCard(socketId) {
    const player = this.players[socketId];
    if (!player) return { success: false, message: 'Giocatore non trovato' };
    if (this.status !== GAME_STATUS.PLAYING) return { success: false, message: 'La partita non è in corso' };
    if (player.pendingCard !== null) return { success: false, message: 'Sostituisci la carta pescata prima di pescarne un’altra' };
    if (this.deck.length === 0) return { success: false, message: 'Mazzo vuoto' };

    const card = this.deck.pop();
    player.pendingCard = card;
    player.hand.push(card);
    this.gameHistory.push({ action: ACTIONS.DRAW_CARD, player: player.name, timestamp: new Date(), card });
    return { success: true, card, playerHand: player.hand.slice() };
  }

  substituteCard(socketId, cardPosition, newCard) {
    const player = this.players[socketId];
    if (!player) return { success: false, message: 'Giocatore non trovato' };
    if (this.status !== GAME_STATUS.PLAYING) return { success: false, message: 'La partita non è in corso' };
    if (!Number.isInteger(cardPosition) || cardPosition < 0 || cardPosition >= MAX_HAND_SIZE) {
      return { success: false, message: 'Posizione carta non valida' };
    }
    if (player.pendingCard === null || player.hand.length !== MAX_HAND_SIZE + 1) {
      return { success: false, message: 'Pesca una carta prima di sostituirne una' };
    }
    if (newCard !== player.pendingCard) {
      return { success: false, message: 'La carta da sostituire non corrisponde a quella pescata' };
    }

    const oldCard = player.hand[cardPosition];
    player.hand[cardPosition] = player.pendingCard;
    player.hand.pop();
    player.pendingCard = null;
    this.discardPile.push(oldCard);
    this.gameHistory.push({ action: ACTIONS.SUBSTITUTE_CARD, player: player.name, timestamp: new Date(), oldCard, newCard });
    return { success: true, playerHand: player.hand.slice() };
  }

  getGameStateForPlayer(socketId) {
    const player = this.players[socketId];
    if (!player) return null;
    return {
      roomId: this.roomId,
      status: this.status,
      currentRound: this.currentRound,
      deckSize: this.deck.length,
      discardPileSize: this.discardPile.length,
      myPlayer: {
        socketId: player.socketId, name: player.name, role: player.role,
        hand: player.hand.slice(), pendingCard: player.pendingCard, score: player.score
      },
      otherPlayers: Object.values(this.players)
        .filter(other => other.socketId !== socketId)
        .map(other => ({ socketId: other.socketId, name: other.name, role: other.role, handSize: other.hand.length - (other.pendingCard === null ? 0 : 1), score: other.score, isActive: other.isActive }))
    };
  }

  getPublicState() {
    return {
      roomId: this.roomId,
      status: this.status,
      playerCount: Object.keys(this.players).length,
      players: Object.values(this.players).map(player => ({
        name: player.name, role: player.role,
        handSize: player.hand.length - (player.pendingCard === null ? 0 : 1), score: player.score
      })),
      deckSize: this.deck.length
    };
  }

  canStartGame() {
    return Object.keys(this.players).length === 4 && this.status === GAME_STATUS.WAITING;
  }

  startGame() {
    if (!this.canStartGame()) return { success: false, message: 'Non ci sono abbastanza giocatori' };
    this.status = GAME_STATUS.PLAYING;
    this.currentRound = 1;
    this.discardPile = [];
    this.initializeDeck();
    Object.values(this.players).forEach(player => {
      player.hand = [];
      player.pendingCard = null;
      for (let i = 0; i < MAX_HAND_SIZE; i++) player.hand.push(this.deck.pop());
    });
    this.gameHistory.push({ action: ACTIONS.GAME_STARTED, timestamp: new Date() });
    return { success: true, message: 'Gioco avviato' };
  }

  endGame() {
    this.status = GAME_STATUS.FINISHED;
    this.gameHistory.push({ action: ACTIONS.GAME_ENDED, timestamp: new Date() });
  }

  getGameHistory() {
    return this.gameHistory.map(entry => {
      const filtered = { ...entry };
      delete filtered.card;
      delete filtered.oldCard;
      delete filtered.newCard;
      return filtered;
    });
  }
}

module.exports = GameRoom;
