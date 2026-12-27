require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const options = {
  host: process.env.DB_HOST || process.env.MYSQLHOST,
  port: Number(process.env.DB_PORT || process.env.MYSQLPORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD || process.env.MYSQLPASSWORD,
  database: process.env.DB_NAME || process.env.MYSQLDATABASE,
  allowPublicKeyRetrieval: true,
};
options.user = options.user || process.env.MYSQLUSER;

if (process.env.DB_SSL_CA_PATH)
  options.ssl = { ca: fs.readFileSync(path.resolve(__dirname, process.env.DB_SSL_CA_PATH)) };
if (process.env.DB_SERVER_PUBLIC_KEY_PATH)
  options.serverPublicKey = fs.readFileSync(path.resolve(__dirname, process.env.DB_SERVER_PUBLIC_KEY_PATH));

module.exports = mysql.createPool(options);
