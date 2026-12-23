const mlbMonitor = require("./mlb-monitor");

exports.handler = async function(event) {
    return mlbMonitor.checkForChanges();
};
