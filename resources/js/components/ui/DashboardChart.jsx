import { useEffect, useRef, useState } from "react";
import ReactApexChart from "react-apexcharts";

export default function DashboardChart({ type, options, series, height = 240 }) {
    const container = useRef(null);
    const [tickLimit, setTickLimit] = useState(2);

    useEffect(() => {
        const element = container.current;
        if (!element) return;

        const updateTickLimit = () => {
            // Leave room for the y-axis before spacing out date labels.
            const labels = Math.floor((element.clientWidth - 56) / 64);
            setTickLimit(Math.max(2, Math.min(6, labels - 1)));
        };
        updateTickLimit();
        const observer = new ResizeObserver(updateTickLimit);
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    return (
        <div ref={container} className="min-w-0 px-3 pb-2 pt-2 sm:px-4">
            <ReactApexChart
                type={type}
                height={height}
                options={{ ...options, xaxis: { ...options.xaxis, tickAmount: Math.min(tickLimit, Math.max(1, options.xaxis.categories.length - 1)) } }}
                series={series}
            />
        </div>
    );
}
