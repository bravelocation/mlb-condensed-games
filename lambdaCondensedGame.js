// For use in AWS Lambda function
const mlbApi = require("./mlb-api");

exports.handler = async function(event) {
    const apiHeader = event.headers.MLBAPIRequest || event.headers.mlbapirequest;

    // Check the request has a valid header
    if (apiHeader == null) {
        console.log("Input error: missing Header" + JSON.stringify(event.headers));
        throw new Error("400 Invalid Input");
    }

    if (apiHeader != process.env.MLBAPIRequest) {
        console.log("Input error: invalid Header:" + JSON.stringify(event.headers));
        throw new Error("400 Invalid Input");
    }

    // Get the parameters from the post request.
    const inputParameters = JSON.parse(event.body);
    const team = inputParameters.params.team;

    if (team === undefined) {
        console.log("Input error: " + JSON.stringify(inputParameters));
        throw new Error("400 Invalid Input");
    }

    let gameDetails;
    try {
        gameDetails = await new Promise((resolve, reject) => {
            mlbApi.findCondensedGameFromYouTube(team.toLowerCase(), (details, error) => {
                if (error) reject(error);
                else resolve(details);
            });
        });
    } catch (error) {
        console.log("Error: " + error);
        throw new Error("500 Internal Error");
    }

    const responseData = gameDetails == null ? {} : gameDetails;
    console.log("Results: " + JSON.stringify(responseData));
    return {
        statusCode: 200,
        body: JSON.stringify(responseData),
        isBase64Encoded: false
    };
};
