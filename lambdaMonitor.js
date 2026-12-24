const mlbMonitor = require("./mlb-monitor");

exports.handler = async function(event) {
    return new Promise((resolve, reject) => {
        mlbMonitor.checkForChanges((error, result) => {
            if (error) reject(error);
            else resolve(result);
        });
    });
};
