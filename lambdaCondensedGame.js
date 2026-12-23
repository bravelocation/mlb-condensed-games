// For use in AWS Lambda function
const mlbApi = require("./mlb-api");

exports.handler = async function(event) {
    const headers = event.headers || {};
    const apiHeader = headers.MLBAPIRequest || headers.mlbapirequest;

    // Check the request has a valid header without logging its secret value.
    if (apiHeader == null || apiHeader !== process.env.MLBAPIRequest) {
        console.log("Input error: missing or invalid header");
        throw new Error("400 Invalid Input");
    }

    // Get the parameters from the post request.
    let inputParameters;
    try {
        inputParameters = JSON.parse(event.body);
    } catch (error) {
        throw new Error("400 Invalid Input");
    }
    const team = inputParameters?.params?.team;

    if (typeof team !== "string") {
        console.log("Input error: missing or invalid team");
        throw new Error("400 Invalid Input");
    }

    let gameDetails;
    try {
        gameDetails = await mlbApi.findCondensedGameFromYouTube(team.toLowerCase());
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
