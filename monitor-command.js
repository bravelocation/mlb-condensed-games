const mlbMonitor = require("./mlb-monitor");
require('dotenv').config();

mlbMonitor.checkForChanges()
    .then(result => console.log(result))
    .catch(error => console.log("Error: " + error));
