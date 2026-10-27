import crypto from 'node:crypto';

export const hashPassword = (password) => {
    if (!password) return '';
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${hash}`;
};

export const verifyPassword = (inputPassword, storedPassword) => {
    if (!storedPassword || !storedPassword.includes(':')) return false;
    const [salt, originalHash] = storedPassword.split(':');
    const hash = crypto.scryptSync(inputPassword, salt, 64).toString('hex');
    return hash === originalHash;
};

