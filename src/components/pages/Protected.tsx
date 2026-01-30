import React, { useState, useEffect } from "react";

type ProtectedProps = {
    token: string;
};

const Protected: React.FC<ProtectedProps> = ({ token }) => {
    const [data, setData] = useState<string[] | null>(null);

    useEffect(() => {
        if (token === "valid-token") {
            setData(["Document 1", "Document 2", "Document 3"]);
        } else {
            setData(null);
        }
    }, [token]);

    return data ? (
        <>
            {data.map((rec) => (
                <h3 key={rec}>{rec}</h3>
            ))}
        </>
    ) : null;
};

export default Protected;
