/* Extra numeric variants for the expanded quiz bank.
   Three alternatives for each calculation question added in 11_quiz_extra.js.
   Each attempt draws one variant, so the same method is practised with new numbers. */

window.NUMERIC_VARIANTS = window.NUMERIC_VARIANTS || {};

/* ---------------- L1 ---------------- */
window.NUMERIC_VARIANTS['Q-L1-20'] = [
  {
    question: 'A differential-drive robot has wheel radius R = 0.1 m, right wheel speed 10 rad/s and left wheel speed 6 rad/s. What is the forward speed v in m/s?',
    numeric: { value: 0.8, tolerance: 0.01, unit: 'm/s' },
    explanation: 'v = R(ωr + ωl)/2 = 0.1 · (10 + 6)/2 = 0.8 m/s. The difference of the wheel speeds would set the turn rate.',
    source: 'L1.4',
  },
  {
    question: 'A differential-drive robot has wheel radius R = 0.2 m, right wheel speed 12 rad/s and left wheel speed 8 rad/s. What is the forward speed v in m/s?',
    numeric: { value: 2.0, tolerance: 0.01, unit: 'm/s' },
    explanation: 'v = R(ωr + ωl)/2 = 0.2 · (12 + 8)/2 = 2.0 m/s.',
    source: 'L1.4',
  },
  {
    question: 'A differential-drive robot has wheel radius R = 0.05 m, right wheel speed 30 rad/s and left wheel speed 10 rad/s. What is the forward speed v in m/s?',
    numeric: { value: 1.0, tolerance: 0.01, unit: 'm/s' },
    explanation: 'v = R(ωr + ωl)/2 = 0.05 · (30 + 10)/2 = 1.0 m/s.',
    source: 'L1.4',
  },
  {
    question: 'A differential-drive robot has wheel radius R = 0.15 m, right wheel speed 6 rad/s and left wheel speed 2 rad/s. What is the forward speed v in m/s?',
    numeric: { value: 0.6, tolerance: 0.01, unit: 'm/s' },
    explanation: 'v = R(ωr + ωl)/2 = 0.15 · (6 + 2)/2 = 0.6 m/s. The wheel-speed difference would set the turn rate.',
    source: 'L1.4',
  },
];

/* ---------------- L2 ---------------- */
window.NUMERIC_VARIANTS['Q-L2-20'] = [
  {
    question: 'A mass–spring–damper has m = 1 kg, b = 4 N·s/m and k = 4 N/m. What is the damping ratio ζ?',
    numeric: { value: 1, tolerance: 0.01, unit: '' },
    explanation: 'ζ = b/(2√(mk)) = 4/(2√4) = 4/4 = 1. The system is critically damped: fastest response with no overshoot.',
    source: 'L2.3',
  },
  {
    question: 'A mass–spring–damper has m = 1 kg, b = 2 N·s/m and k = 4 N/m. What is the damping ratio ζ?',
    numeric: { value: 0.5, tolerance: 0.01, unit: '' },
    explanation: 'ζ = b/(2√(mk)) = 2/(2√4) = 2/4 = 0.5. The system is underdamped and will ring.',
    source: 'L2.3',
  },
  {
    question: 'A mass–spring–damper has m = 4 kg, b = 8 N·s/m and k = 4 N/m. What is the damping ratio ζ?',
    numeric: { value: 1, tolerance: 0.01, unit: '' },
    explanation: 'ζ = b/(2√(mk)) = 8/(2√16) = 8/8 = 1. The system is critically damped.',
    source: 'L2.3',
  },
  {
    question: 'A mass–spring–damper has m = 2 kg, b = 6 N·s/m and k = 8 N/m. What is the damping ratio ζ?',
    numeric: { value: 0.75, tolerance: 0.01, unit: '' },
    explanation: 'ζ = b/(2√(mk)) = 6/(2√16) = 6/8 = 0.75. The system is underdamped, but with little overshoot.',
    source: 'L2.3',
  },
];

/* ---------------- L3 ---------------- */
window.NUMERIC_VARIANTS['Q-L3-19'] = [
  {
    question: 'RK4 with step Δt has a global error of 0.16. Estimate the error with step Δt/2.',
    numeric: { value: 0.01, tolerance: 0.001, unit: '' },
    explanation: 'RK4 is fourth order, so halving Δt reduces the global error by 2⁴ = 16. 0.16/16 = 0.01.',
    source: 'L3.4',
  },
  {
    question: 'RK4 with step Δt has a global error of 0.32. Estimate the error with step Δt/2.',
    numeric: { value: 0.02, tolerance: 0.001, unit: '' },
    explanation: 'RK4 is fourth order, so halving Δt reduces the global error by 2⁴ = 16. 0.32/16 = 0.02.',
    source: 'L3.4',
  },
  {
    question: 'RK4 with step Δt has a global error of 0.08. Estimate the error with step Δt/2.',
    numeric: { value: 0.005, tolerance: 0.0005, unit: '' },
    explanation: 'Halving the step reduces RK4’s global error by 16. 0.08/16 = 0.005.',
    source: 'L3.4',
  },
  {
    question: 'RK4 with step Δt has a global error of 1.6. Estimate the error with step Δt/2.',
    numeric: { value: 0.1, tolerance: 0.005, unit: '' },
    explanation: 'Halving the step reduces RK4’s global error by 16. 1.6/16 = 0.1.',
    source: 'L3.4',
  },
];

/* ---------------- L4 ---------------- */
window.NUMERIC_VARIANTS['Q-L4-19'] = [
  {
    question: 'Prior variance P⁻ = 9 and sensor variance R = 3. What is the Kalman gain K?',
    numeric: { value: 0.75, tolerance: 0.01, unit: '' },
    explanation: 'K = P⁻/(P⁻ + R) = 9/(9 + 3) = 0.75. The filter trusts the sensor more than the prior.',
    source: 'L4.2',
  },
  {
    question: 'Prior variance P⁻ = 4 and sensor variance R = 4. What is the Kalman gain K?',
    numeric: { value: 0.5, tolerance: 0.01, unit: '' },
    explanation: 'K = P⁻/(P⁻ + R) = 4/(4 + 4) = 0.5. The prior and the sensor are equally uncertain, so the filter averages them.',
    source: 'L4.2',
  },
  {
    question: 'Prior variance P⁻ = 16 and sensor variance R = 4. What is the Kalman gain K?',
    numeric: { value: 0.8, tolerance: 0.01, unit: '' },
    explanation: 'K = P⁻/(P⁻ + R) = 16/(16 + 4) = 0.8. The filter trusts the sensor more than the prior.',
    source: 'L4.2',
  },
  {
    question: 'Prior variance P⁻ = 2 and sensor variance R = 6. What is the Kalman gain K?',
    numeric: { value: 0.25, tolerance: 0.01, unit: '' },
    explanation: 'K = P⁻/(P⁻ + R) = 2/(2 + 6) = 0.25. The filter trusts the prior more than the noisy sensor.',
    source: 'L4.2',
  },
];

window.NUMERIC_VARIANTS['Q-L4-20'] = [
  {
    question: 'A scalar Kalman update has gain K = 0.8 and prior variance P⁻ = 4. What is the posterior variance P⁺?',
    numeric: { value: 0.8, tolerance: 0.01, unit: '' },
    explanation: 'P⁺ = (1 − K)P⁻ = (1 − 0.8)·4 = 0.8. The measurement reduces the uncertainty but does not eliminate it.',
    source: 'L4.2',
  },
  {
    question: 'A scalar Kalman update has gain K = 0.5 and prior variance P⁻ = 10. What is the posterior variance P⁺?',
    numeric: { value: 5, tolerance: 0.01, unit: '' },
    explanation: 'P⁺ = (1 − K)P⁻ = (1 − 0.5)·10 = 5. The measurement halves the uncertainty.',
    source: 'L4.2',
  },
  {
    question: 'A scalar Kalman update has gain K = 0.25 and prior variance P⁻ = 8. What is the posterior variance P⁺?',
    numeric: { value: 6, tolerance: 0.01, unit: '' },
    explanation: 'P⁺ = (1 − K)P⁻ = (1 − 0.25)·8 = 6. A small gain means the measurement barely changes the estimate.',
    source: 'L4.2',
  },
  {
    question: 'A scalar Kalman update has gain K = 0.6 and prior variance P⁻ = 5. What is the posterior variance P⁺?',
    numeric: { value: 2, tolerance: 0.01, unit: '' },
    explanation: 'P⁺ = (1 − K)P⁻ = (1 − 0.6)·5 = 2. The measurement removes 60% of the prior uncertainty.',
    source: 'L4.2',
  },
];

/* ---------------- L5 ---------------- */
window.NUMERIC_VARIANTS['Q-L5-20'] = [
  {
    question: 'Cruise control: b = 50 N·s/m, Kp = 200, reference r = 20 m/s. What is the steady-state speed vss in m/s?',
    numeric: { value: 16, tolerance: 0.05, unit: 'm/s' },
    explanation: 'vss = Kp r/(b + Kp) = 200·20/(50 + 200) = 4000/250 = 16 m/s. The remaining 4 m/s is the steady-state error that an integrator would remove.',
    source: 'L5.2',
  },
  {
    question: 'Cruise control: b = 50 N·s/m, Kp = 300, reference r = 20 m/s. What is the steady-state speed vss in m/s?',
    numeric: { value: 17.14, tolerance: 0.05, unit: 'm/s' },
    explanation: 'vss = Kp r/(b + Kp) = 300·20/(50 + 300) = 6000/350 ≈ 17.14 m/s. The remaining 2.86 m/s is steady-state error.',
    source: 'L5.2',
  },
  {
    question: 'Cruise control: b = 100 N·s/m, Kp = 400, reference r = 15 m/s. What is the steady-state speed vss in m/s?',
    numeric: { value: 12, tolerance: 0.05, unit: 'm/s' },
    explanation: 'vss = Kp r/(b + Kp) = 400·15/(100 + 400) = 6000/500 = 12 m/s. The error is 3 m/s.',
    source: 'L5.2',
  },
  {
    question: 'Cruise control: b = 50 N·s/m, Kp = 100, reference r = 20 m/s. What is the steady-state speed vss in m/s?',
    numeric: { value: 13.33, tolerance: 0.05, unit: 'm/s' },
    explanation: 'vss = Kp r/(b + Kp) = 100·20/(50 + 100) = 2000/150 ≈ 13.33 m/s. A smaller Kp leaves a larger error.',
    source: 'L5.2',
  },
];

window.NUMERIC_VARIANTS['Q-L5-21'] = [
  {
    question: 'For the cart with A = [[0,1],[0,0]], B = [[0],[1]], Q = diag(1,0) and R = 1, what is the second LQR gain k2?',
    numeric: { value: 1.414, tolerance: 0.01, unit: '' },
    explanation: 'Riccati gives P = [[√2, 1],[1, √2]], so K = R⁻¹BᵀP = [1, √2]. Thus k2 = √2 ≈ 1.414.',
    source: 'L5.4',
  },
  {
    question: 'For the cart with A = [[0,1],[0,0]], B = [[0],[1]], Q = diag(9,0) and R = 1, what is the second LQR gain k2?',
    numeric: { value: 2.449, tolerance: 0.01, unit: '' },
    explanation: 'Riccati gives p2 = √9 = 3 and p3 = √(2p2) = √6 ≈ 2.449. Since K = [p2, p3], k2 ≈ 2.449.',
    source: 'L5.4',
  },
  {
    question: 'For the cart with A = [[0,1],[0,0]], B = [[0],[1]], Q = diag(16,0) and R = 1, what is the second LQR gain k2?',
    numeric: { value: 2.828, tolerance: 0.01, unit: '' },
    explanation: 'p2 = √16 = 4 and p3 = √(2·4) = √8 ≈ 2.828. Thus k2 ≈ 2.828.',
    source: 'L5.4',
  },
  {
    question: 'For the cart with A = [[0,1],[0,0]], B = [[0],[1]], Q = diag(25,0) and R = 1, what is the second LQR gain k2?',
    numeric: { value: 3.162, tolerance: 0.01, unit: '' },
    explanation: 'p2 = √25 = 5 and p3 = √(2·5) = √10 ≈ 3.162. Thus k2 ≈ 3.162.',
    source: 'L5.4',
  },
];

/* ---------------- L6 ---------------- */
window.NUMERIC_VARIANTS['Q-L6-19'] = [
  {
    question: 'Two independent sensors have variances 9 and 1. What weight does the better (variance 1) sensor get?',
    numeric: { value: 0.9, tolerance: 0.01, unit: '' },
    explanation: 'Weights are proportional to 1/σ². The better sensor has precision 1; the other has 1/9. Its weight is 1/(1 + 1/9) = 0.9.',
    source: 'L6.1',
  },
  {
    question: 'Two independent sensors have variances 4 and 1. What weight does the better (variance 1) sensor get?',
    numeric: { value: 0.8, tolerance: 0.01, unit: '' },
    explanation: 'Weights are proportional to 1/σ². The better sensor has precision 1; the other has 1/4. Its weight is 1/(1 + 1/4) = 0.8.',
    source: 'L6.1',
  },
  {
    question: 'Two independent sensors have variances 25 and 1. What weight does the better (variance 1) sensor get?',
    numeric: { value: 0.962, tolerance: 0.01, unit: '' },
    explanation: 'The better sensor has precision 1; the other has 1/25. Its weight is 1/(1 + 1/25) = 25/26 ≈ 0.962.',
    source: 'L6.1',
  },
  {
    question: 'Two independent sensors have variances 16 and 4. What weight does the better (variance 4) sensor get?',
    numeric: { value: 0.8, tolerance: 0.01, unit: '' },
    explanation: 'The better sensor has precision 1/4; the other has 1/16. Its weight is (1/4)/(1/4 + 1/16) = 0.8.',
    source: 'L6.1',
  },
];

window.NUMERIC_VARIANTS['Q-L6-20'] = [
  {
    question: 'Two independent sensors have variances 4 and 1. What is the fused variance?',
    numeric: { value: 0.8, tolerance: 0.01, unit: '' },
    explanation: '1/σf² = 1/4 + 1/1 = 1.25, so σf² = 1/1.25 = 0.8. The fused variance is below both inputs.',
    source: 'L6.1',
  },
  {
    question: 'Two independent sensors have variances 9 and 9. What is the fused variance?',
    numeric: { value: 4.5, tolerance: 0.01, unit: '' },
    explanation: '1/σf² = 1/9 + 1/9 = 2/9, so σf² = 9/2 = 4.5. Two equally good sensors halve the variance.',
    source: 'L6.1',
  },
  {
    question: 'Two independent sensors have variances 4 and 4. What is the fused variance?',
    numeric: { value: 2, tolerance: 0.01, unit: '' },
    explanation: '1/σf² = 1/4 + 1/4 = 1/2, so σf² = 2. The fused variance is half of either input.',
    source: 'L6.1',
  },
  {
    question: 'Two independent sensors have variances 16 and 4. What is the fused variance?',
    numeric: { value: 3.2, tolerance: 0.01, unit: '' },
    explanation: '1/σf² = 1/16 + 1/4 = 5/16, so σf² = 16/5 = 3.2. It is below the better sensor’s variance of 4.',
    source: 'L6.1',
  },
];

/* ---------------- L7 ---------------- */
window.NUMERIC_VARIANTS['Q-L7-19'] = [
  {
    question: 'A planar two-link arm has L₁ = L₂ = 1 and target (2, 0). What is θ₂ in degrees?',
    numeric: { value: 0, tolerance: 0.5, unit: '°' },
    explanation: 'c₂ = (x² + y² − L₁² − L₂²)/(2L₁L₂) = (4 − 1 − 1)/2 = 1, so θ₂ = 0°. The arm is fully stretched and the target is on the workspace boundary.',
    source: 'L7.2',
  },
  {
    question: 'A planar two-link arm has L₁ = L₂ = 1 and target (1, 0). What is |θ₂| in degrees?',
    numeric: { value: 120, tolerance: 0.5, unit: '°' },
    explanation: 'c₂ = (x² + y² − L₁² − L₂²)/(2L₁L₂) = (1 − 2)/2 = −0.5, so |θ₂| = 120°. The two signs are elbow-up and elbow-down.',
    source: 'L7.2',
  },
  {
    question: 'A planar two-link arm has L₁ = L₂ = 1 and target (1.732, 0). What is |θ₂| in degrees?',
    numeric: { value: 60, tolerance: 0.5, unit: '°' },
    explanation: 'c₂ = (3 − 2)/2 ≈ 0.5, so |θ₂| ≈ 60°. The target is just inside the workspace boundary.',
    source: 'L7.2',
  },
  {
    question: 'A planar two-link arm has L₁ = L₂ = 1 and target (1.5, 0). What is |θ₂| in degrees?',
    numeric: { value: 82.82, tolerance: 0.5, unit: '°' },
    explanation: 'c₂ = (2.25 − 2)/2 = 0.125, so |θ₂| = acos(0.125) ≈ 82.82°.',
    source: 'L7.2',
  },
];

/* ---------------- L8 ---------------- */
window.NUMERIC_VARIANTS['Q-L8-20'] = [
  {
    question: 'How many sigma points does a UKF use for a 3D state?',
    numeric: { value: 7, tolerance: 0, unit: 'points' },
    explanation: 'A UKF uses 2n + 1 sigma points. For n = 3: 2·3 + 1 = 7.',
    source: 'L8.3',
  },
  {
    question: 'How many sigma points does a UKF use for a 2D state?',
    numeric: { value: 5, tolerance: 0, unit: 'points' },
    explanation: 'A UKF uses 2n + 1 sigma points. For n = 2: 2·2 + 1 = 5.',
    source: 'L8.3',
  },
  {
    question: 'How many sigma points does a UKF use for a 4D state?',
    numeric: { value: 9, tolerance: 0, unit: 'points' },
    explanation: 'A UKF uses 2n + 1 sigma points. For n = 4: 2·4 + 1 = 9.',
    source: 'L8.3',
  },
  {
    question: 'How many sigma points does a UKF use for a 6D state?',
    numeric: { value: 13, tolerance: 0, unit: 'points' },
    explanation: 'A UKF uses 2n + 1 sigma points. For n = 6: 2·6 + 1 = 13.',
    source: 'L8.3',
  },
];
