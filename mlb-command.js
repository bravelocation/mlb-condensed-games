const mlbApi = require("./mlb-api");

// Read date and team from command line
if (process.argv.length < 3) {
    console.log("Usage: node mlb-command.js [Mets]");
    process.exit();
}

const teamName = process.argv[2].toLowerCase();

mlbApi.findCondensedGameFromYouTube(teamName)
    .then(gameDetails => {
        const responseData = gameDetails == null ? {} : gameDetails;
        console.log("Game details: " + JSON.stringify(responseData));
    })
    .catch(error => console.log("ERROR:" + error));
