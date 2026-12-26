

(() => {
    "use strict";

    // =====================================================
    // 1. DOM ELEMENTS AND API URLS
    // =====================================================

    const $ = (id) => document.getElementById(id);
    const body = document.body;

    const api = {
        state: body.dataset.stateUrl,
        simulate: body.dataset.simulateUrl,
        ambulance: body.dataset.ambulanceUrl,
        incident: body.dataset.incidentUrl,
        history: body.dataset.historyUrl,
        events: body.dataset.eventsUrl,
        analytics: body.dataset.analyticsUrl
    };

    const directions = ["north", "south", "east", "west"];

    let trafficChart = null;
    let latestSnapshot = null;
    let controls = null;

    // =====================================================
    // 2. GLOBAL 3D STATE
    // =====================================================

    let scene = null;
    let camera = null;
    let renderer = null;

    let vehicles = [];
    let signalBulbs = {};
    let animationStarted = false;

    const STOP_LINE = 7.5;
    const RECYCLE_LIMIT = 35;

    const VEHICLE_GAP = 4.2;
    const AMBULANCE_GAP = 5.0;

    const intersectionControl = {
        occupied: false,
        currentVehicle: null
    };

    const signalColors = {
        north: "red",
        south: "red",
        east: "red",
        west: "red"
    };

    const normalSignalColors = {
        north: "red",
        south: "red",
        east: "red",
        west: "red"
    };

    const ambulancePriority = {
        active: false,
        direction: null,
        vehicle: null
    };

    // =====================================================
    // 3. DIRECTION AND LANE HELPERS
    // =====================================================

    function getDirectionVector(direction) {
        const vectors = {
            north: new THREE.Vector3(0, 0, 1),
            south: new THREE.Vector3(0, 0, -1),
            east: new THREE.Vector3(-1, 0, 0),
            west: new THREE.Vector3(1, 0, 0)
        };

        return vectors[direction]
            ? vectors[direction].clone()
            : new THREE.Vector3(0, 0, 1);
    }

    function getLanePosition(direction) {
        const movement = getDirectionVector(direction);

        return new THREE.Vector3(
            movement.z * 1.8,
            0,
            -movement.x * 1.8
        );
    }

    function getVehicleRotation(direction) {
        const rotations = {
            north: 0,
            south: Math.PI,
            east: -Math.PI / 2,
            west: Math.PI / 2
        };

        return rotations[direction] ?? 0;
    }

    function getApproachPosition(direction, distance = 27) {
        const lane = getLanePosition(direction);

        switch (direction) {
            case "north":
                return { x: lane.x, z: -distance };
            case "south":
                return { x: lane.x, z: distance };
            case "east":
                return { x: distance, z: lane.z };
            case "west":
                return { x: -distance, z: lane.z };
            default:
                return { x: lane.x, z: -distance };
        }
    }

    // =====================================================
    // 4. HELPER FUNCTIONS
    // =====================================================

    function showMessage(message, isError = false) {
        const element = $("control-message");
        if (!element) return;

        element.textContent = message;
        element.style.color = isError ? "#FF3B30" : "#00E676";
    }

    function getCookie(name) {
        const cookies = document.cookie.split(";");

        for (const cookie of cookies) {
            const trimmed = cookie.trim();

            if (trimmed.startsWith(name + "=")) {
                return decodeURIComponent(
                    trimmed.substring(name.length + 1)
                );
            }
        }

        return null;
    }

    async function apiRequest(url, options = {}) {
        if (!url) {
            throw new Error("API URL is missing.");
        }

        const headers = {
            ...options.headers
        };

        if (options.body && !headers["Content-Type"]) {
            headers["Content-Type"] = "application/json";
        }

        if (options.method && options.method !== "GET") {
            const csrfToken = getCookie("csrftoken");

            if (csrfToken) {
                headers["X-CSRFToken"] = csrfToken;
            }
        }

        const response = await fetch(url, {
            ...options,
            headers
        });

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));

            throw new Error(
                errorData.error ||
                errorData.detail ||
                `Request failed: ${response.status}`
            );
        }

        if (response.status === 204) return {};

        const contentType = response.headers.get("content-type") || "";

        if (contentType.includes("application/json")) {
            return response.json();
        }

        return {};
    }

    function getList(data) {
        if (Array.isArray(data)) return data;
        if (data && Array.isArray(data.results)) return data.results;
        if (data && Array.isArray(data.history)) return data.history;
        if (data && Array.isArray(data.events)) return data.events;

        return [];
    }

    // =====================================================
    // 5. DASHBOARD STATISTICS
    // =====================================================
     
    let congestionChart = null;
    let congestionHistory = [];
    let lastCongestionSnapshotId = null;

    function updateTrafficChart(snapshot) {
    const trafficCanvas = $("trafficChart");
    const congestionCanvas = $("congestionChart");

    if (!trafficCanvas || typeof Chart === "undefined" || !snapshot) return;

    const values = [
        Number(snapshot.north_count || 0),
        Number(snapshot.south_count || 0),
        Number(snapshot.east_count || 0),
        Number(snapshot.west_count || 0)
    ];

    const directionLabels = ["North", "South", "East", "West"];

    // =====================================
    // TRAFFIC VOLUME - SPIKE STYLE
    // =====================================

    if (!trafficChart) {
        trafficChart = new Chart(trafficCanvas, {
            type: "line",
            data: {
                labels: directionLabels,
                datasets: [{
                    label: "Vehicle Count",
                    data: values,
                    borderColor: "#00A8FF",
                    backgroundColor: "rgba(0,168,255,0.12)",
                    borderWidth: 3,
                    fill: true,
                    tension: 0,
                    pointRadius: 6,
                    pointHoverRadius: 9,
                    pointBackgroundColor: [
                        "#00A8FF",
                        "#00E676",
                        "#FFB020",
                        "#A78BFA"
                    ],
                    pointBorderColor: "#111827",
                    pointBorderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        grid: {
                            color: "rgba(255,255,255,0.08)"
                        },
                        ticks: { color: "#A8B4C7" }
                    },
                    x: {
                        grid: { display: false },
                        ticks: { color: "#A8B4C7" }
                    }
                }
            }
        });
    } else {
        trafficChart.data.datasets[0].data = values;
        trafficChart.update();
    }

    // =====================================
    // CONGESTION TREND - LIVE HISTORY
    // =====================================

    if (congestionCanvas) {
        const total = values.reduce((sum, value) => sum + value, 0);

        const congestion = Math.min(
            100,
            Math.round((total / 320) * 100)
        );

        const currentTime = new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit"
        });
        
        const snapshotId = snapshot.id ?? null;

if (snapshotId !== null && snapshotId === lastCongestionSnapshotId) {
    return;
}

lastCongestionSnapshotId = snapshotId;


        congestionHistory.push({
            time: currentTime,
            value: congestion
        });

        if (congestionHistory.length > 12) {
            congestionHistory.shift();
        }

        const trendLabels = congestionHistory.map(item => item.time);
        const historyValues = congestionHistory.map(item => item.value);

        if (!congestionChart) {
            congestionChart = new Chart(congestionCanvas, {
                type: "line",
                data: {
                    labels: trendLabels,
                    datasets: [{
                        label: "Congestion",
                        data: historyValues,
                        borderColor: "#FFB020",
                        backgroundColor: "rgba(255,176,32,0.12)",
                        borderWidth: 3,
                        fill: true,
                        tension: 0.4,
                        pointRadius: 4,
                        pointBackgroundColor: "#FFB020",
                        pointBorderColor: "#111827",
                        pointBorderWidth: 2
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: {
                        duration: 500
                    },
                    plugins: {
                        legend: { display: false }
                    },
                    scales: {
                        y: {
                            min: 0,
                            max: 100,
                            grid: {
                                color: "rgba(255,255,255,0.08)"
                            },
                            ticks: {
                                color: "#A8B4C7",
                                callback: value => value + "%"
                            }
                        },
                        x: {
                            grid: { display: false },
                            ticks: { color: "#A8B4C7" }
                        }
                    }
                }
            });
        } else {
            congestionChart.data.labels = trendLabels;
            congestionChart.data.datasets[0].data = historyValues;
            congestionChart.update();
        }
    }
}

    function updateStatistics(snapshot) {
    if (!snapshot) return;

    latestSnapshot = snapshot;

    const counts = {
        north: Number(snapshot.north_count || 0),
        south: Number(snapshot.south_count || 0),
        east: Number(snapshot.east_count || 0),
        west: Number(snapshot.west_count || 0)
    };

    const total = Object.values(counts).reduce(
        (sum, value) => sum + value,
        0
    );

    const density = Math.min(
        100,
        Math.round((total / 320) * 100)
    );

    if ($("totalVehicles")) {
        $("totalVehicles").textContent = total;
    }

    if ($("trafficDensity")) {
        $("trafficDensity").textContent = density + "%";
    }

    if ($("congestionLevel")) {
        $("congestionLevel").textContent =
            snapshot.congestion_level || "Unknown";
    }

    if ($("predictionStatus")) {
        $("predictionStatus").textContent = "Simulation Active";
    }

    directions.forEach((direction) => {
        const countElement = $(`${direction}-count`);
        const barElement = $(`${direction}-bar`);

        if (countElement) {
            countElement.textContent = counts[direction];
        }

        if (barElement) {
            const percentage = Math.min(
                100,
                (counts[direction] / 80) * 100
            );

            barElement.style.width = percentage + "%";
        }
    });

    updateTrafficChart(snapshot);
}
    // =====================================================
    // 6. TRAFFIC SIGNAL CONTROL
    // =====================================================

    function updateSignalDisplay(direction, color, priority = false) {
        if (!directions.includes(direction)) return;

        const signalElement = $(`signal-${direction}`);

        if (signalElement) {
            signalElement.querySelectorAll(".light").forEach((light) => {
                light.classList.remove("active");
            });

            const activeLight = signalElement.querySelector(
                `.light.${color}`
            );

            if (activeLight) {
                activeLight.classList.add("active");
            }
        }

        const statusElement = $(`${direction}-signal-status`);

        if (statusElement) {
            statusElement.textContent = priority
                ? "AMBULANCE PRIORITY"
                : color.toUpperCase();
        }

        update3DTrafficSignal(direction, color);
    }

    function updateSignals(signals) {
        let signalList = [];

        if (Array.isArray(signals)) {
            signalList = signals;
        } else if (signals && typeof signals === "object") {
            signalList = Object.entries(signals).map(
                ([direction, value]) => ({
                    direction,
                    color: typeof value === "string"
                        ? value
                        : value?.color,
                    is_priority: typeof value === "object"
                        ? Boolean(value?.is_priority)
                        : false
                })
            );
        }

        signalList.forEach((signal) => {
            const direction = signal.direction;
            const color = String(signal.color || "red").toLowerCase();

            if (!directions.includes(direction)) return;
            if (!["red", "yellow", "green"].includes(color)) return;

            if (!ambulancePriority.active) {
                normalSignalColors[direction] = color;
            }
        });

        if (ambulancePriority.active) {
            applyAmbulanceSignals();
            return;
        }

        directions.forEach((direction) => {
            updateSignalDisplay(
                direction,
                normalSignalColors[direction],
                false
            );
        });
    }

    // =====================================================
    // 7. TRAFFIC CHART
    // =====================================================

     function updateTrafficChart(snapshot) {
    if (!snapshot) return;

    const trafficCanvas = $("trafficChart");
    const congestionCanvas = $("congestionChart");

    if (typeof Chart === "undefined") {
        console.error("Chart.js is not loaded.");
        return;
    }

    const values = [
        Number(snapshot.north_count || 0),
        Number(snapshot.south_count || 0),
        Number(snapshot.east_count || 0),
        Number(snapshot.west_count || 0)
    ];

    const directionLabels = ["North", "South", "East", "West"];

    // TRAFFIC VOLUME
    if (trafficCanvas) {
        if (!trafficChart) {
            trafficChart = new Chart(trafficCanvas, {
                type: "line",
                data: {
                    labels: directionLabels,
                    datasets: [{
                        label: "Vehicle Count",
                        data: values,
                        borderColor: "#00A8FF",
                        backgroundColor: "rgba(0,168,255,0.12)",
                        borderWidth: 3,
                        fill: true,
                        tension: 0,
                        pointRadius: 6,
                        pointBackgroundColor: [
                            "#00A8FF", "#00E676",
                            "#FFB020", "#A78BFA"
                        ],
                        pointBorderColor: "#111827",
                        pointBorderWidth: 2
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { display: false }
                    },
                    scales: {
                        y: {
                            beginAtZero: true,
                            grid: {
                                color: "rgba(255,255,255,0.08)"
                            },
                            ticks: { color: "#A8B4C7" }
                        },
                        x: {
                            grid: { display: false },
                            ticks: { color: "#A8B4C7" }
                        }
                    }
                }
            });
        } else {
            trafficChart.data.datasets[0].data = values;
            trafficChart.update();
        }
    }

    // CONGESTION TREND
    if (congestionCanvas) {
        const total = values.reduce((sum, value) => sum + value, 0);
        const congestion = Math.min(100, Math.round((total / 320) * 100));

        const currentTime = new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit"
        });

        congestionHistory.push({
            time: currentTime,
            value: congestion
        });

        if (congestionHistory.length > 12) {
            congestionHistory.shift();
        }

        const trendLabels = congestionHistory.map(item => item.time);
        const trendValues = congestionHistory.map(item => item.value);

        if (!congestionChart) {
            congestionChart = new Chart(congestionCanvas, {
                type: "line",
                data: {
                    labels: trendLabels,
                    datasets: [{
                        label: "Congestion",
                        data: trendValues,
                        borderColor: "#FFB020",
                        backgroundColor: "rgba(255,176,32,0.12)",
                        borderWidth: 3,
                        fill: true,
                        tension: 0.4,
                        pointRadius: 4,
                        pointBackgroundColor: "#FFB020",
                        pointBorderColor: "#111827",
                        pointBorderWidth: 2
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: {
                        duration: 500
                    },
                    plugins: {
                        legend: { display: false }
                    },
                    scales: {
                        y: {
                            min: 0,
                            max: 100,
                            grid: {
                                color: "rgba(255,255,255,0.08)"
                            },
                            ticks: {
                                color: "#A8B4C7",
                                callback: value => value + "%"
                            }
                        },
                        x: {
                            grid: { display: false },
                            ticks: { color: "#A8B4C7" }
                        }
                    }
                }
            });
        } else {
            congestionChart.data.labels = trendLabels;
            congestionChart.data.datasets[0].data = trendValues;
            congestionChart.update();
        }
    }
}

    // =====================================================
    // 8. EVENT HISTORY
    // =====================================================

    function updateEventHistory(events) {
        const tableBody = $("eventHistory");
        if (!tableBody) return;

        tableBody.innerHTML = "";

        if (!events.length) {
            const row = document.createElement("tr");
            const cell = document.createElement("td");

            cell.colSpan = 4;
            cell.textContent = "No events available.";

            row.appendChild(cell);
            tableBody.appendChild(row);
            return;
        }

        events.slice(0, 10).forEach((event) => {
            const row = document.createElement("tr");

            const values = [
                event.event_type || "Event",
                event.direction || "-",
                event.description || "-",
                event.created_at
                    ? new Date(event.created_at).toLocaleString()
                    : "-"
            ];

            values.forEach((value) => {
                const cell = document.createElement("td");
                cell.textContent = value;
                row.appendChild(cell);
            });

            tableBody.appendChild(row);
        });
    }

    // =====================================================
    // 9. LOAD DASHBOARD DATA
    // =====================================================

    async function loadDashboard() {
        try {
            const [
                signalData,
                historyData,
                eventData,
                analyticsData
            ] = await Promise.all([
                apiRequest(api.state),
                apiRequest(api.history),
                apiRequest(api.events),
                apiRequest(api.analytics)
            ]);

            updateSignals(signalData?.signals || signalData);

            const history = getList(historyData);

            if (history.length > 0) {
                updateStatistics(history[0]);
            }

            updateEventHistory(getList(eventData));

            if (analyticsData && $("predictionStatus")) {
                $("predictionStatus").textContent =
                    analyticsData.current_congestion || "Active";
            }

            console.log("Dashboard data loaded successfully.");

        } catch (error) {
            console.error("Dashboard loading error:", error);

            showMessage(
                "Unable to load dashboard data. Check API endpoints.",
                true
            );
        }
    }

    // =====================================================
    // 10. TRAFFIC SIMULATION
    // =====================================================

    async function simulateTraffic() {
        const button = $("simulateBtn");

        try {
            if (button) button.disabled = true;

            showMessage("Generating traffic simulation...");

            const snapshot = await apiRequest(api.simulate, {
                method: "POST",
                body: JSON.stringify({})
            });

            updateStatistics(snapshot);
            await loadDashboard();

            if (ambulancePriority.active) {
                applyAmbulanceSignals();
            }

            showMessage("Traffic simulation completed successfully.");

        } catch (error) {
            console.error("Simulation error:", error);
            showMessage(error.message, true);

        } finally {
            if (button) button.disabled = false;
        }
    }

    // =====================================================
    // 11. AMBULANCE PRIORITY
    // =====================================================

    function applyAmbulanceSignals() {
        if (!ambulancePriority.active) return;

        directions.forEach((direction) => {
            const color =
                direction === ambulancePriority.direction
                    ? "green"
                    : "red";

            updateSignalDisplay(
                direction,
                color,
                direction === ambulancePriority.direction
            );
        });
    }

    function getAmbulanceSpawnPosition(direction) {
        const normalLane = getLanePosition(direction);
        const priorityLane = normalLane.clone().negate();
        const distance = 27;

        switch (direction) {
            case "north":
                return { x: priorityLane.x, z: -distance };
            case "south":
                return { x: priorityLane.x, z: distance };
            case "east":
                return { x: distance, z: priorityLane.z };
            case "west":
                return { x: -distance, z: priorityLane.z };
            default:
                return { x: priorityLane.x, z: -distance };
        }
    }

    async function activateAmbulance() {
        const button = $("ambulanceBtn");

        if (ambulancePriority.active) {
            showMessage("An ambulance priority is already active.", true);
            return;
        }

        if (!scene || typeof THREE === "undefined") {
            showMessage("3D traffic scene is not ready.", true);
            return;
        }

        const input = prompt(
            "Select ambulance direction: north, south, east, west",
            "north"
        );

        if (!input) return;

        const direction = input.trim().toLowerCase();

        if (!directions.includes(direction)) {
            showMessage("Invalid ambulance direction.", true);
            return;
        }

        try {
            if (button) button.disabled = true;

            showMessage("Activating ambulance priority...");

            // Send priority request to Django.
            await apiRequest(api.ambulance, {
                method: "POST",
                body: JSON.stringify({
                    direction: direction
                })
            });

            // Activate local priority only after backend success.
            ambulancePriority.active = true;
            ambulancePriority.direction = direction;

            const position = getAmbulanceSpawnPosition(direction);

            const ambulance = createAmbulance(
                direction,
                position
            );

            ambulancePriority.vehicle = ambulance;

            applyAmbulanceSignals();

            showMessage(
                `Ambulance priority activated for ${direction.toUpperCase()}.`
            );

            console.log("Ambulance priority activated:", direction);

        } catch (error) {
            console.error("Ambulance activation error:", error);

            ambulancePriority.active = false;
            ambulancePriority.direction = null;
            ambulancePriority.vehicle = null;

            showMessage(error.message, true);

        } finally {
            if (button) button.disabled = false;
        }
    }

    // =====================================================
    // 12. REPORT TRAFFIC INCIDENT
    // =====================================================

    async function reportIncident() {
        const description = prompt(
            "Describe the traffic incident:"
        );

        if (!description || !description.trim()) return;

        const direction = prompt(
            "Enter direction: north, south, east, west"
        );

        if (!direction) return;

        const selectedDirection = direction.trim().toLowerCase();

        if (!directions.includes(selectedDirection)) {
            showMessage("Invalid direction selected.", true);
            return;
        }

        const incidentType = prompt(
            "Incident type: accident, vehicle_breakdown, road_block, emergency",
            "accident"
        );

        if (!incidentType) return;

        const allowedTypes = [
            "accident",
            "vehicle_breakdown",
            "road_block",
            "emergency"
        ];

        if (!allowedTypes.includes(incidentType)) {
            showMessage("Invalid incident type.", true);
            return;
        }

        try {
            showMessage("Reporting traffic incident...");

            await apiRequest(api.incident, {
                method: "POST",
                body: JSON.stringify({
                    incident_type: incidentType,
                    severity: "medium",
                    status: "reported",
                    direction: selectedDirection,
                    description: description.trim()
                })
            });

            showMessage("Traffic incident reported successfully.");
            await loadDashboard();

        } catch (error) {
            console.error("Incident reporting error:", error);
            showMessage(error.message, true);
        }
    }

    // =====================================================
    // 13. LIVE CLOCK
    // =====================================================

    function updateClock() {
        const clock = $("clock");
        if (!clock) return;

        clock.textContent = new Date().toLocaleTimeString();
    }

    // =====================================================
    // 14. SIDEBAR NAVIGATION
    // =====================================================

    function setupNavigation() {
        const links = document.querySelectorAll(".nav-link");

        links.forEach((link) => {
            link.addEventListener("click", (event) => {
                const targetId = link.getAttribute("href");

                if (!targetId || !targetId.startsWith("#")) return;

                const target = $(targetId.substring(1));
                if (!target) return;

                event.preventDefault();

                links.forEach((item) => {
                    item.classList.remove("active");
                });

                link.classList.add("active");

                target.scrollIntoView({
                    behavior: "smooth",
                    block: "start"
                });
            });
        });
    }

    // =====================================================
    // 15. THREE.JS MATERIALS
    // =====================================================

    function makeMaterial(color, roughness = 0.8, metalness = 0) {
        return new THREE.MeshStandardMaterial({
            color,
            roughness,
            metalness
        });
    }

    // =====================================================
    // 16. CITY ENVIRONMENT
    // =====================================================

    function createCityEnvironment() {
        const ground = new THREE.Mesh(
            new THREE.PlaneGeometry(65, 65),
            makeMaterial(0x354b3d)
        );

        ground.rotation.x = -Math.PI / 2;
        ground.position.y = -0.15;
        scene.add(ground);

        const horizontalRoad = new THREE.Mesh(
            new THREE.BoxGeometry(65, 0.18, 9),
            makeMaterial(0x303944)
        );

        horizontalRoad.position.y = 0;
        scene.add(horizontalRoad);

        const verticalRoad = new THREE.Mesh(
            new THREE.BoxGeometry(9, 0.18, 65),
            makeMaterial(0x303944)
        );

        verticalRoad.position.y = 0.01;
        scene.add(verticalRoad);

        const edgeMaterial = new THREE.MeshBasicMaterial({
            color: 0xffffff
        });

        [-6.1, 6.1].forEach((z) => {
            const line = new THREE.Mesh(
                new THREE.BoxGeometry(65, 0.035, 0.12),
                edgeMaterial
            );

            line.position.set(0, 0.11, z);
            scene.add(line);
        });

        [-6.1, 6.1].forEach((x) => {
            const line = new THREE.Mesh(
                new THREE.BoxGeometry(0.12, 0.035, 65),
                edgeMaterial
            );

            line.position.set(x, 0.11, 0);
            scene.add(line);
        });

        const laneMaterial = new THREE.MeshBasicMaterial({
            color: 0xe5e7eb
        });

        for (let p = -30; p <= 30; p += 4) {
            if (Math.abs(p) < 9) continue;

            const hLine = new THREE.Mesh(
                new THREE.BoxGeometry(2, 0.035, 0.10),
                laneMaterial
            );

            hLine.position.set(p, 0.12, 0);
            scene.add(hLine);

            const vLine = new THREE.Mesh(
                new THREE.BoxGeometry(0.10, 0.035, 2),
                laneMaterial
            );

            vLine.position.set(0, 0.12, p);
            scene.add(vLine);
        }

        function createCrosswalk(x, z, horizontal) {
            for (let i = -4; i <= 4; i++) {
                const stripe = new THREE.Mesh(
                    new THREE.BoxGeometry(
                        horizontal ? 0.14 : 0.65,
                        0.045,
                        horizontal ? 0.65 : 0.14
                    ),
                    makeMaterial(0xffffff)
                );

                if (horizontal) {
                    stripe.position.set(x + i * 0.8, 0.13, z);
                } else {
                    stripe.position.set(x, 0.13, z + i * 0.8);
                }

                scene.add(stripe);
            }
        }

        createCrosswalk(-7.5, 0, true);
        createCrosswalk(7.5, 0, true);
        createCrosswalk(0, -7.5, false);
        createCrosswalk(0, 7.5, false);

        const sidewalkMaterial = makeMaterial(0x9ca3af);

        const sidewalks = [
            [65, 0.35, 1.2, 0, 0.05, -6.9],
            [65, 0.35, 1.2, 0, 0.05, 6.9],
            [1.2, 0.35, 65, -6.9, 0.05, 0],
            [1.2, 0.35, 65, 6.9, 0.05, 0]
        ];

        sidewalks.forEach((item) => {
            const sidewalk = new THREE.Mesh(
                new THREE.BoxGeometry(item[0], item[1], item[2]),
                sidewalkMaterial
            );

            sidewalk.position.set(item[3], item[4], item[5]);
            scene.add(sidewalk);
        });

        createRoadDrains();
        createBuildings();
        createStreetLights();
    }

    // =====================================================
    // 17. ROAD DRAINS
    // =====================================================

    function createRoadDrains() {
        const drainMaterial = makeMaterial(0x626d78);

        const waterMaterial = new THREE.MeshStandardMaterial({
            color: 0x247a9c,
            roughness: 0.3,
            metalness: 0.2
        });

        [-4.9, 4.9].forEach((z) => {
            const drain = new THREE.Mesh(
                new THREE.BoxGeometry(65, 0.22, 0.55),
                drainMaterial
            );

            drain.position.set(0, 0.02, z);
            scene.add(drain);

            const water = new THREE.Mesh(
                new THREE.BoxGeometry(64.8, 0.025, 0.32),
                waterMaterial
            );

            water.position.set(0, 0.145, z);
            scene.add(water);
        });

        [-4.9, 4.9].forEach((x) => {
            const drain = new THREE.Mesh(
                new THREE.BoxGeometry(0.55, 0.22, 65),
                drainMaterial
            );

            drain.position.set(x, 0.02, 0);
            scene.add(drain);

            const water = new THREE.Mesh(
                new THREE.BoxGeometry(0.32, 0.025, 64.8),
                waterMaterial
            );

            water.position.set(x, 0.145, 0);
            scene.add(water);
        });
    }

    // =====================================================
    // 18. CITY BUILDINGS
    // =====================================================

    function createBuildings() {
        const buildings = [
            [-20, -20, 7, 12, 8, 0x526b83],
            [20, -20, 8, 16, 7, 0x445b73],
            [-20, 20, 8, 10, 9, 0x526b83],
            [20, 20, 7, 14, 8, 0x445b73],
            [-29, 0, 5, 9, 7, 0x60758b],
            [29, 0, 5, 11, 7, 0x60758b]
        ];

        buildings.forEach((data) => {
            const [x, z, width, height, depth, color] = data;

            const building = new THREE.Mesh(
                new THREE.BoxGeometry(width, height, depth),
                makeMaterial(color, 0.7, 0.1)
            );

            building.position.set(x, height / 2 - 0.1, z);
            scene.add(building);

            const windowMaterial = new THREE.MeshStandardMaterial({
                color: 0x8bd8ff,
                emissive: 0x245577,
                emissiveIntensity: 0.45
            });

            for (let row = 1; row < height / 2; row++) {
                for (let col = -1; col <= 1; col++) {
                    const windowMesh = new THREE.Mesh(
                        new THREE.BoxGeometry(0.7, 0.8, 0.08),
                        windowMaterial
                    );

                    windowMesh.position.set(
                        x + col * 1.5,
                        row * 2,
                        z + depth / 2 + 0.05
                    );

                    scene.add(windowMesh);
                }
            }
        });
    }

    // =====================================================
    // 19. STREET LIGHTS
    // =====================================================

    function createStreetLights() {
        const positions = [
            [-9, -9],
            [9, -9],
            [-9, 9],
            [9, 9]
        ];

        positions.forEach(([x, z]) => {
            const pole = new THREE.Mesh(
                new THREE.CylinderGeometry(0.07, 0.09, 4, 12),
                makeMaterial(0x9ca3af, 0.35, 0.7)
            );

            pole.position.set(x, 2, z);
            scene.add(pole);

            const lamp = new THREE.PointLight(0x9fdcff, 0.7, 9);

            lamp.position.set(x, 4.1, z);
            scene.add(lamp);

            const bulb = new THREE.Mesh(
                new THREE.SphereGeometry(0.2, 12, 12),
                new THREE.MeshBasicMaterial({
                    color: 0xc9ecff
                })
            );

            bulb.position.set(x, 4.1, z);
            scene.add(bulb);
        });
    }

    // =====================================================
    // 20. CREATE NORMAL VEHICLES
    // =====================================================

    function createVehicle(color, direction, position, route) {
        const vehicle = new THREE.Group();

        const mainBody = new THREE.Mesh(
            new THREE.BoxGeometry(1.45, 0.65, 2.5),
            makeMaterial(color, 0.35, 0.45)
        );

        mainBody.position.y = 0.65;
        vehicle.add(mainBody);

        const cabin = new THREE.Mesh(
            new THREE.BoxGeometry(1.15, 0.65, 1.35),
            makeMaterial(0x8bd8ff, 0.2, 0.15)
        );

        cabin.position.set(0, 1.25, -0.12);
        vehicle.add(cabin);

        const bumper = new THREE.Mesh(
            new THREE.BoxGeometry(1.4, 0.2, 0.18),
            makeMaterial(0x222831, 0.45)
        );

        bumper.position.set(0, 0.43, 1.3);
        vehicle.add(bumper);

        [-0.48, 0.48].forEach((x) => {
            const headlight = new THREE.Mesh(
                new THREE.BoxGeometry(0.25, 0.15, 0.08),
                new THREE.MeshBasicMaterial({ color: 0xffffff })
            );

            headlight.position.set(x, 0.75, 1.28);
            vehicle.add(headlight);

            const tailLight = new THREE.Mesh(
                new THREE.BoxGeometry(0.25, 0.15, 0.08),
                new THREE.MeshBasicMaterial({ color: 0xff2020 })
            );

            tailLight.position.set(x, 0.75, -1.28);
            vehicle.add(tailLight);
        });

        const wheelMaterial = makeMaterial(0x111827, 0.9);

        [
            [-0.76, 0.35, -0.8],
            [0.76, 0.35, -0.8],
            [-0.76, 0.35, 0.8],
            [0.76, 0.35, 0.8]
        ].forEach(([x, y, z]) => {
            const wheel = new THREE.Mesh(
                new THREE.CylinderGeometry(0.3, 0.3, 0.16, 16),
                wheelMaterial
            );

            wheel.rotation.z = Math.PI / 2;
            wheel.position.set(x, y, z);
            vehicle.add(wheel);
        });

        vehicle.rotation.y = getVehicleRotation(direction);
        vehicle.position.set(position.x, 0, position.z);

        scene.add(vehicle);

        const vehicleData = {
            mesh: vehicle,
            direction,
            originalDirection: direction,
            route,
            originalRoute: route,

            lane: direction === "north" || direction === "south"
                ? position.x
                : position.z,

            speed: 0.055,
            moving: true,
            isAmbulance: false,

            path: null,
            pathProgress: 0,

            hasEnteredIntersection: false,
            exiting: false,

            exitDirection: null,
            exitVector: null
        };

        vehicles.push(vehicleData);
        return vehicleData;
    }

    // =====================================================
    // 21. CREATE AMBULANCE
    // =====================================================

    function createAmbulance(direction, position) {
        const ambulance = new THREE.Group();

        const mainBody = new THREE.Mesh(
            new THREE.BoxGeometry(1.5, 0.8, 3),
            makeMaterial(0xffffff, 0.3)
        );

        mainBody.position.y = 0.7;
        ambulance.add(mainBody);

        const cabin = new THREE.Mesh(
            new THREE.BoxGeometry(1.3, 0.75, 1.3),
            makeMaterial(0xb8e8ff, 0.2)
        );

        cabin.position.set(0, 1.4, 0.35);
        ambulance.add(cabin);

        [-0.76, 0.76].forEach((x) => {
            const stripe = new THREE.Mesh(
                new THREE.BoxGeometry(0.04, 0.22, 2),
                makeMaterial(0xff2020)
            );

            stripe.position.set(x, 0.75, -0.2);
            ambulance.add(stripe);
        });

        const crossMaterial = makeMaterial(0xff2020);

        const crossVertical = new THREE.Mesh(
            new THREE.BoxGeometry(0.08, 0.45, 0.12),
            crossMaterial
        );

        crossVertical.position.set(0, 1.4, -0.4);
        ambulance.add(crossVertical);

        const crossHorizontal = new THREE.Mesh(
            new THREE.BoxGeometry(0.4, 0.12, 0.12),
            crossMaterial
        );

        crossHorizontal.position.set(0, 1.4, -0.4);
        ambulance.add(crossHorizontal);

        const redLight = new THREE.Mesh(
            new THREE.BoxGeometry(0.3, 0.16, 0.25),
            new THREE.MeshBasicMaterial({ color: 0xff0000 })
        );

        redLight.position.set(-0.25, 1.85, 0.3);
        ambulance.add(redLight);

        const blueLight = new THREE.Mesh(
            new THREE.BoxGeometry(0.3, 0.16, 0.25),
            new THREE.MeshBasicMaterial({ color: 0x0066ff })
        );

        blueLight.position.set(0.25, 1.85, 0.3);
        ambulance.add(blueLight);

        const wheelMaterial = makeMaterial(0x111111);

        [
            [-0.78, 0.35, -0.9],
            [0.78, 0.35, -0.9],
            [-0.78, 0.35, 0.9],
            [0.78, 0.35, 0.9]
        ].forEach(([x, y, z]) => {
            const wheel = new THREE.Mesh(
                new THREE.CylinderGeometry(0.3, 0.3, 0.16, 16),
                wheelMaterial
            );

            wheel.rotation.z = Math.PI / 2;
            wheel.position.set(x, y, z);
            ambulance.add(wheel);
        });

        ambulance.rotation.y = getVehicleRotation(direction);
        ambulance.position.set(position.x, 0, position.z);

        scene.add(ambulance);

        const ambulanceVehicle = {
            mesh: ambulance,
            direction,
            originalDirection: direction,

            route: "straight",
            originalRoute: "straight",

            lane: direction === "north" || direction === "south"
                ? position.x
                : position.z,

            speed: 0.085,
            moving: true,
            isAmbulance: true,

            path: null,
            pathProgress: 0,

            hasEnteredIntersection: false,
            exiting: false,

            exitDirection: null,
            exitVector: null
        };

        vehicles.push(ambulanceVehicle);
        return ambulanceVehicle;
    }

    // =====================================================
    // 22. TRAFFIC SIGNALS IN 3D
    // =====================================================

    function create3DTrafficSignals() {
        const positions = {
            north: [8.2, -8.2],
            south: [-8.2, 8.2],
            east: [8.2, 8.2],
            west: [-8.2, -8.2]
        };

        directions.forEach((direction) => {
            const [x, z] = positions[direction];

            const pole = new THREE.Mesh(
                new THREE.CylinderGeometry(0.1, 0.12, 3.2, 12),
                makeMaterial(0x9ca3af, 0.35, 0.7)
            );

            pole.position.set(x, 1.6, z);
            scene.add(pole);

            const housing = new THREE.Group();

            const caseMesh = new THREE.Mesh(
                new THREE.BoxGeometry(0.8, 1.9, 0.55),
                makeMaterial(0x111827, 0.4)
            );

            housing.add(caseMesh);

            const bulbs = {};

            const colors = {
                red: 0xff3b30,
                yellow: 0xffb020,
                green: 0x00e676
            };

            ["red", "yellow", "green"].forEach((color, index) => {
                const bulb = new THREE.Mesh(
                    new THREE.SphereGeometry(0.23, 20, 20),
                    new THREE.MeshStandardMaterial({
                        color: colors[color],
                        emissive: colors[color],
                        emissiveIntensity: 0.05
                    })
                );

                bulb.position.set(0, 0.58 - index * 0.58, 0.31);

                housing.add(bulb);
                bulbs[color] = bulb;
            });

            housing.position.set(x, 3.3, z);
            housing.lookAt(0, 3.3, 0);

            scene.add(housing);

            signalBulbs[direction] = bulbs;
            update3DTrafficSignal(direction, "red");
        });
    }

    function update3DTrafficSignal(direction, color) {
        const bulbs = signalBulbs[direction];
        if (!bulbs) return;

        signalColors[direction] = color;

        const colors = {
            red: 0xff3b30,
            yellow: 0xffb020,
            green: 0x00e676
        };

        Object.entries(bulbs).forEach(([name, bulb]) => {
            const active = name === color;

            bulb.material.emissive.setHex(colors[name]);
            bulb.material.emissiveIntensity = active ? 2.5 : 0.05;
            bulb.scale.setScalar(active ? 1.2 : 0.85);
        });
    }

    // =====================================================
    // 23. ROUTE CALCULATION
    // =====================================================

    function getExitVector(direction, route) {
        const incoming = getDirectionVector(direction);

        if (route === "left") {
            return new THREE.Vector3(
                incoming.z,
                0,
                -incoming.x
            );
        }

        if (route === "right") {
            return new THREE.Vector3(
                -incoming.z,
                0,
                incoming.x
            );
        }

        return incoming.clone();
    }

    function getExitDirection(direction, route) {
        const outgoing = getExitVector(direction, route);

        if (outgoing.x > 0.5) return "east";
        if (outgoing.x < -0.5) return "west";
        if (outgoing.z > 0.5) return "south";

        return "north";
    }

    // =====================================================
    // 24. VEHICLE COLLISION / FOLLOWING
    // =====================================================

    function isVehicleAhead(vehicle) {
        const current = vehicle.mesh.position;

        const movement = vehicle.exiting
            ? vehicle.exitVector
            : getDirectionVector(vehicle.direction);

        if (!movement) return false;

        return vehicles.some((other) => {
            if (other === vehicle) return false;

            // Ambulance has a temporary priority lane.
            if (vehicle.isAmbulance && !vehicle.exiting) {
                return false;
            }

            const sameApproach =
                !vehicle.exiting &&
                !other.exiting &&
                !other.path &&
                !other.isAmbulance &&
                other.originalDirection === vehicle.direction &&
                Math.abs(other.lane - vehicle.lane) < 0.5;

            const sameExit =
                vehicle.exiting &&
                other.exiting &&
                other.exitDirection === vehicle.exitDirection;

            if (!sameApproach && !sameExit) return false;

            const difference = other.mesh.position.clone().sub(current);
            const forwardDistance = difference.dot(movement);

            if (forwardDistance <= 0) return false;

            const lateralDistance = Math.abs(
                movement.x * difference.z -
                movement.z * difference.x
            );

            if (lateralDistance > 1.5) return false;

            const requiredGap =
                vehicle.isAmbulance || other.isAmbulance
                    ? AMBULANCE_GAP
                    : VEHICLE_GAP;

            return forwardDistance < requiredGap;
        });
    }

    // =====================================================
    // 25. CREATE INTERSECTION PATH
    // =====================================================
     
    function createVehiclePath(vehicle) {
    if (intersectionControl.occupied) return false;

     // Wait until normal vehicles completely clear the intersection.
    if (vehicle.isAmbulance) {
        const normalVehicleStillClearing = vehicles.some((other) => {
            if (other === vehicle || other.isAmbulance) return false;

            const isClearing = other.path || other.exiting ||
                other.hasEnteredIntersection;

            return isClearing &&
                other.mesh.position.length() < 16;
        });

        if (normalVehicleStillClearing) return false;
    }

    if (ambulancePriority.active && !vehicle.isAmbulance) {
        return false;
    }

    if (
        vehicle.isAmbulance &&
        (
            !ambulancePriority.active ||
            vehicle.direction !== ambulancePriority.direction
        )
    ) {
        return false;
    }

    const incoming = getDirectionVector(vehicle.direction);

    const outgoing = vehicle.isAmbulance
        ? incoming.clone()
        : getExitVector(vehicle.direction, vehicle.route);

    const exitDirection = vehicle.isAmbulance
        ? getExitDirection(vehicle.direction, "straight")
        : getExitDirection(vehicle.direction, vehicle.route);

    const start = vehicle.mesh.position.clone();

    // Keep the vehicle in its correct left-hand traffic lane.
    const exitLane = new THREE.Vector3(
        outgoing.z * 1.8,
        0,
        -outgoing.x * 1.8
    );

    // Stop the path shortly after the vehicle clears the crossing.
    // Previously this was 25 units, causing unnecessary delay.
    const CLEARANCE_DISTANCE = 11.5;

    const end = new THREE.Vector3(
        outgoing.x * CLEARANCE_DISTANCE + exitLane.x,
        0,
        outgoing.z * CLEARANCE_DISTANCE + exitLane.z
    );

    // Smooth turning path.
    const control1 = start.clone().add(
        incoming.clone().multiplyScalar(4.5)
    );

    const control2 = end.clone().sub(
        outgoing.clone().multiplyScalar(4.5)
    );

    const path = new THREE.CubicBezierCurve3(
        start,
        control1,
        control2,
        end
    );

    // Lock only after a valid path has been prepared.
    intersectionControl.occupied = true;
    intersectionControl.currentVehicle = vehicle;

    vehicle.path = path;
    vehicle.pathProgress = 0;
    vehicle.hasEnteredIntersection = true;
    vehicle.exitDirection = exitDirection;
    vehicle.exitVector = outgoing.clone();

    return true;
}
    
    // =====================================================
    // 26. RELEASE INTERSECTION
    // =====================================================

    function releaseIntersection(vehicle) {
        if (intersectionControl.currentVehicle === vehicle) {
            intersectionControl.occupied = false;
            intersectionControl.currentVehicle = null;
        }
    }

    // =====================================================
    // 27. FINISH AMBULANCE PRIORITY
    // =====================================================

    function finishAmbulancePriority(vehicle) {
        if (!vehicle.isAmbulance) return;

        releaseIntersection(vehicle);

        scene.remove(vehicle.mesh);

        vehicles = vehicles.filter(
            (item) => item !== vehicle
        );

        ambulancePriority.active = false;
        ambulancePriority.direction = null;
        ambulancePriority.vehicle = null;

        directions.forEach((direction) => {
            const color = normalSignalColors[direction] || "red";
            updateSignalDisplay(direction, color, false);
        });

        showMessage(
            "Ambulance crossed successfully. Normal traffic resumed."
        );

        // Refresh backend dashboard data.
        loadDashboard();
    }

    // =====================================================
    // 28. RECYCLE NORMAL VEHICLES
    // =====================================================

    function recycleVehicle(vehicle) {
        const direction = vehicle.originalDirection;
        const position = getApproachPosition(direction, 27);

        vehicle.mesh.position.set(position.x, 0, position.z);

        vehicle.direction = direction;
        vehicle.route = vehicle.originalRoute;

        vehicle.path = null;
        vehicle.pathProgress = 0;

        vehicle.hasEnteredIntersection = false;
        vehicle.exiting = false;

        vehicle.exitDirection = null;
        vehicle.exitVector = null;

        vehicle.mesh.rotation.y = getVehicleRotation(direction);
    }

    // =====================================================
    // 29. MOVE VEHICLE
    // =====================================================

    function moveVehicle(vehicle) {
        const mesh = vehicle.mesh;

        // A. Vehicle crossing the intersection.
        if (vehicle.path) {
            const pathLength = vehicle.path.getLength();

            vehicle.pathProgress += vehicle.speed / pathLength;

            vehicle.pathProgress = Math.min(
                vehicle.pathProgress,
                1
            );

            mesh.position.copy(
                vehicle.path.getPoint(vehicle.pathProgress)
            );

            const tangent = vehicle.path.getTangent(
                vehicle.pathProgress
            );

            mesh.rotation.y = Math.atan2(
                tangent.x,
                tangent.z
            );

            if (vehicle.pathProgress >= 1) {
                vehicle.path = null;
                vehicle.pathProgress = 0;

                vehicle.hasEnteredIntersection = false;
                vehicle.exiting = true;

                releaseIntersection(vehicle);
            }

            return;
        }

        // B. Vehicle leaving the intersection.
        if (vehicle.exiting) {
            mesh.position.addScaledVector(
                vehicle.exitVector,
                vehicle.speed
            );

            if (
                Math.abs(mesh.position.x) > RECYCLE_LIMIT ||
                Math.abs(mesh.position.z) > RECYCLE_LIMIT
            ) {
                if (vehicle.isAmbulance) {
                    finishAmbulancePriority(vehicle);
                } else {
                    recycleVehicle(vehicle);
                }
            }

            return;
        }

        // C. Vehicle following.
        if (isVehicleAhead(vehicle)) return;

        const movement = getDirectionVector(vehicle.direction);
        const progress = mesh.position.dot(movement);

        const atStopLine = progress >= -STOP_LINE;

        // D. Stop ordinary traffic during ambulance priority.
        if (ambulancePriority.active && !vehicle.isAmbulance) {
            if (atStopLine) return;
        }

        // E. Check signal.
        const green = vehicle.isAmbulance
            ? (
                ambulancePriority.active &&
                ambulancePriority.direction === vehicle.direction
            )
            : (
                !ambulancePriority.active &&
                signalColors[vehicle.direction] === "green"
            );

        // F. Enter intersection.
        if (atStopLine) {
            if (!green) return;

            if (progress > -STOP_LINE) {
                const correction = -STOP_LINE - progress;

                mesh.position.addScaledVector(
                    movement,
                    correction
                );
            }

            createVehiclePath(vehicle);
            return;
        }

        // G. Approach movement.
        const nextPosition = mesh.position.clone().addScaledVector(
            movement,
            vehicle.speed
        );

        const nextProgress = nextPosition.dot(movement);

        if (nextProgress > -STOP_LINE) {
            const correction = -STOP_LINE - progress;

            mesh.position.addScaledVector(
                movement,
                correction
            );

            return;
        }

        mesh.position.copy(nextPosition);
    }

    // =====================================================
    // 30. INITIALIZE 3D SCENE
    // =====================================================

    function initialize3D() {
        const container = $("scene-container");

        if (!container || typeof THREE === "undefined") {
            console.error("3D container or Three.js missing.");
            showMessage("3D scene or Three.js is missing.", true);
            return;
        }

        try {
            scene = new THREE.Scene();

            scene.background = new THREE.Color(0x172235);
            scene.fog = new THREE.Fog(0x172235, 45, 100);

            const width = container.clientWidth || 800;
            const height = container.clientHeight || 500;

            camera = new THREE.PerspectiveCamera(
                42,
                width / height,
                0.1,
                300
            );

            camera.position.set(30, 31, 30);
            camera.lookAt(0, 0, 0);

            renderer = new THREE.WebGLRenderer({
                antialias: true
            });

            renderer.setPixelRatio(
                Math.min(window.devicePixelRatio, 2)
            );

            renderer.setSize(width, height);

            renderer.shadowMap.enabled = true;
            renderer.shadowMap.type = THREE.PCFSoftShadowMap;

            container.appendChild(renderer.domElement);

            if (THREE.OrbitControls) {
                controls = new THREE.OrbitControls(
                    camera,
                    renderer.domElement
                );

                controls.enableDamping = true;
                controls.dampingFactor = 0.05;

                controls.enableRotate = true;
                controls.enableZoom = true;
                controls.enablePan = true;

                controls.minDistance = 12;
                controls.maxDistance = 85;
                controls.maxPolarAngle = Math.PI / 2.05;
            }

            scene.add(
                new THREE.AmbientLight(0xffffff, 1.1)
            );

            const sunlight = new THREE.DirectionalLight(
                0xffffff,
                1.8
            );

            sunlight.position.set(20, 35, 15);
            sunlight.castShadow = true;

            scene.add(sunlight);

            createCityEnvironment();
            create3DTrafficSignals();

            const colors = [
                0x00a8ff,
                0x00e676,
                0xffb020,
                0xa78bfa,
                0xff3b30,
                0xffffff
            ];

            const routes = ["straight", "left", "right"];

            // Three vehicles on each approach.
            for (let i = 0; i < 3; i++) {
                const distance = 27 - i * 7;
                const route = routes[i];

                createVehicle(
                    colors[i],
                    "north",
                    getApproachPosition("north", distance),
                    route
                );

                createVehicle(
                    colors[i + 1],
                    "south",
                    getApproachPosition("south", distance),
                    route
                );

                createVehicle(
                    colors[i + 2],
                    "east",
                    getApproachPosition("east", distance),
                    route
                );

                createVehicle(
                    colors[i + 3],
                    "west",
                    getApproachPosition("west", distance),
                    route
                );
            }

            const loading = container.querySelector(".scene-loading");

            if (loading) {
                loading.style.display = "none";
            }

            animationStarted = true;
            animate3D();

            console.log(
                "SmartFlow 3D City initialized successfully."
            );

        } catch (error) {
            console.error("3D initialization error:", error);
            showMessage("3D scene initialization failed.", true);
        }
    }

    // =====================================================
    // 31. ANIMATION LOOP
    // =====================================================

    function animate3D() {
        if (!animationStarted || !renderer) return;

        requestAnimationFrame(animate3D);

        [...vehicles].forEach((vehicle) => {
            moveVehicle(vehicle);
        });

        if (controls) {
            controls.update();
        }

        renderer.render(scene, camera);
    }

    // =====================================================
    // 32. RESPONSIVE CAMERA
    // =====================================================

    window.addEventListener("resize", () => {
        const container = $("scene-container");

        if (!container || !renderer || !camera) return;

        const width = container.clientWidth;
        const height = container.clientHeight;

        if (!width || !height) return;

        camera.aspect = width / height;
        camera.updateProjectionMatrix();

        renderer.setSize(width, height);
    });

    // =====================================================
    // 33. BUTTON EVENT LISTENERS
    // =====================================================

    function setupButtons() {
        const simulateBtn = $("simulateBtn");
        const ambulanceBtn = $("ambulanceBtn");
        const incidentBtn = $("incidentBtn");

        if (simulateBtn) {
            simulateBtn.addEventListener("click", simulateTraffic);
        }

        if (ambulanceBtn) {
            ambulanceBtn.addEventListener("click", activateAmbulance);
        }

        if (incidentBtn) {
            incidentBtn.addEventListener("click", reportIncident);
        }
    }

    // =====================================================
    // 34. APPLICATION INITIALIZATION
    // =====================================================

    function initializeApp() {
        console.log(
            "SmartFlow Traffic Intelligence started."
        );

        setupButtons();
        setupNavigation();

        updateClock();
        setInterval(updateClock, 1000);

        initialize3D();
        loadDashboard();
    }

    if (document.readyState === "loading") {
        document.addEventListener(
            "DOMContentLoaded",
            initializeApp,
            { once: true }
        );
    } else {
        initializeApp();
    }

})();
