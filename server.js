const path = require("path");

// Next.js standalone server starts on process.env.PORT
// Hostinger's Phusion Passenger provides this automatically
process.env.PORT = process.env.PORT || 3000;

// Load the Next.js standalone server
require("./.next/standalone/server.js");
