export const CLIENT_EVENTS = {
  ROOM_CREATE: 'room:create',
  ROOM_JOIN: 'room:join',
  ROOM_REJOIN: 'room:rejoin',
  ROOM_LEAVE: 'room:leave',
  ROOM_SETTINGS: 'room:settings',
  ROOM_KICK: 'room:kick',
  GAME_START: 'game:start',
  GAME_READY: 'game:ready',
  CLUE_SUBMIT: 'clue:submit',
  DISCUSSION_END: 'discussion:end',
  VOTE_CAST: 'vote:cast',
  GUESS_SUBMIT: 'guess:submit',
  GAME_PLAY_AGAIN: 'game:playAgain',
} as const;

export const SERVER_EVENTS = {
  ROOM_STATE: 'room:state',
  ROUND_PRIVATE: 'round:private',
  ROUND_RESULT: 'round:result',
  ROOM_CLOSED: 'room:closed',
  ROOM_KICKED: 'room:kicked',
} as const;
