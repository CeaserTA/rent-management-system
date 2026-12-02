// cPanel/Passenger startup file. Passenger supplies PORT; config.ts falls back
// to the local-development API_PORT when PORT is not present.
require('./dist/src/main.js');
