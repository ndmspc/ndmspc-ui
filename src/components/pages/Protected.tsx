import React, { useState, useEffect } from "react";
import axios from "axios";

type ProtectedProps = {
    token: string;
};

const Protected: React.FC<ProtectedProps> = ({ token }) => {
    const [data, setData] = useState<string[] | null>(null);

    useEffect(() => {
        const config = {
            headers: {
                authorization: `Bearer ${token}`,
            },
        };

        axios
            .get<string[]>("/documents", config)
            .then(res => setData(res.data))
            .catch(console.error);
    }, [token]);

    return data ? (
        <>
            {data.map(rec => (
                <h3 key={rec}>{rec}</h3>
            ))}
        </>
    ) : (
        <div>Protected</div>
    );
};

export default Protected;
