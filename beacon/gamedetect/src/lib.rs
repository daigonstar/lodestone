//! Game detection shared by Lodestone and Lodestone Beacon, so a fix lands in both apps.
//!
//! Local files and the process list only: no network, nothing is written. Today this covers Steam
//! (install folders, libraries, installed games, and which one is running). Lodestone has more stores
//! of its own; they move here as Beacon needs them.

pub mod steam;
pub mod vdf;
