//! Where a recipe's run that ended before its last step is continued from, and what
//! crosses into the run that continues it (plan mU, task B0c, items 1 to 3; ADR 0033,
//! "What a stopped run keeps").
//!
//! A run that ended before the step at `at` (the step after the one `until` named, or
//! the step that failed or was cancelled) is continued from `at`, unless a step from
//! there on takes what an earlier step measured: what a step measured is no artifact,
//! and nobody can give it, so the continuation starts at the earliest such measuring
//! step instead, which runs again ([`Shape::resumes`]). What crosses is every output of
//! a step before the start that a step of the stretch, or an output the recipe then hands
//! back, takes ([`Shape::crossing`]): the runner keeps exactly those of a run that ended
//! early, and the door binds exactly those to the continuation's `from_<step>_<port>`.
//!
//! One shape serves both: the runner's, of its checked recipe, and the door's, of the
//! recipe's text.

use super::{Binding, Checked, MEASUREMENTS, Param, Recipe, RecipeError, Written};

/// What a recipe's steps take of each other: each step's id, the outputs of earlier steps
/// it takes, by step and port, and the earlier steps whose measurements it takes; and the
/// outputs of steps the recipe hands back.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Shape {
    steps: Vec<Shaped>,
    outputs: Vec<(String, String)>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct Shaped {
    id: String,
    takes: Vec<(String, String)>,
    measured: Vec<String>,
    /// The recipe's own inputs it takes, artifacts and texts.
    uses: Vec<String>,
}

/// A step that runs again, and why: the step of the stretch that takes what it measured.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Again {
    pub step: String,
    pub taken_by: String,
}

impl Shape {
    /// The shape of a checked recipe.
    pub fn of_checked(recipe: &Checked) -> Shape {
        let steps = (recipe.steps.iter())
            .map(|step| Shaped {
                id: step.id.clone(),
                takes: (step.inputs.iter())
                    .filter_map(|(_, binding)| of_step(binding))
                    .collect(),
                measured: (step.arguments.iter())
                    .filter_map(|(_, param)| match param {
                        Param::Measured(from) => Some(from.clone()),
                        _ => None,
                    })
                    .collect(),
                uses: (step.inputs.iter())
                    .filter_map(|(_, binding)| match binding {
                        Binding::Input(name) => Some(name.clone()),
                        Binding::Step { .. } => None,
                    })
                    .chain(step.arguments.iter().filter_map(|(_, param)| match param {
                        Param::Input(name) => Some(name.clone()),
                        _ => None,
                    }))
                    .collect(),
            })
            .collect();
        let outputs = (recipe.outputs.iter())
            .filter_map(|output| of_step(&output.binding))
            .collect();
        Shape { steps, outputs }
    }

    /// The shape of a recipe's text, read as the runner's check reads it: a port bound
    /// to `<step>.<output>`, and an argument written `<step>.measurements` that names an
    /// earlier step.
    pub fn of_text(text: &str) -> Result<Shape, RecipeError> {
        let recipe = Recipe::read(text)?;
        let mut steps: Vec<Shaped> = Vec::new();
        for step in &recipe.steps {
            let takes = (step.inputs.values())
                .filter_map(|written| Binding::parse(written).as_ref().and_then(of_step))
                .collect();
            let measured = (step.params.values())
                .filter_map(|written| match written {
                    Written::Text(text) => {
                        let from = text.strip_suffix(MEASUREMENTS)?.strip_suffix('.')?;
                        steps.iter().any(|b| b.id == from).then(|| from.to_owned())
                    }
                    _ => None,
                })
                .collect();
            let inputs =
                (step.inputs.values()).filter_map(|written| match Binding::parse(written) {
                    Some(Binding::Input(name)) => Some(name),
                    _ => None,
                });
            let texts = (step.params.values()).filter_map(|written| match written {
                Written::Text(text) => text.strip_prefix("inputs.").map(str::to_owned),
                _ => None,
            });
            steps.push(Shaped {
                id: step.id.clone(),
                takes,
                measured,
                uses: inputs.chain(texts).collect(),
            });
        }
        let outputs = (recipe.outputs.values())
            .filter_map(|written| Binding::parse(written).as_ref().and_then(of_step))
            .collect();
        Ok(Shape { steps, outputs })
    }

    /// The steps' ids, in order.
    pub fn steps(&self) -> Vec<&str> {
        self.steps.iter().map(|step| step.id.as_str()).collect()
    }

    /// The place of the step of this id.
    pub fn place(&self, id: &str) -> Option<usize> {
        self.steps.iter().position(|step| step.id == id)
    }

    /// Where a run that ended before the step at `at`, and was to run up to the step at
    /// `last`, is continued from: `at`, or the earliest step before it whose measurements
    /// a step from there to `last` takes, and so on until none does; and each step that
    /// runs again for it, with the step that takes what it measured.
    pub fn resumes(&self, at: usize, last: usize) -> (usize, Vec<Again>) {
        let mut from = at;
        let mut again = Vec::new();
        loop {
            let earliest = (self.steps.iter().enumerate())
                .skip(from)
                .take((last + 1).saturating_sub(from))
                .flat_map(|(_, step)| step.measured.iter().map(move |of| (of, &step.id)))
                .filter_map(|(of, by)| Some((self.place(of)?, by)))
                .filter(|(place, _)| *place < from)
                .min_by_key(|(place, _)| *place);
            let Some((place, by)) = earliest else {
                return (from, again);
            };
            again.push(Again {
                step: self.steps[place].id.clone(),
                taken_by: by.clone(),
            });
            from = place;
        }
    }

    /// Every output of a step before `from` that a step from `from` to `last` takes, and,
    /// when `last` is the last step, that an output of the recipe takes: by step and
    /// port, in the order of the steps, then of the ports, each once.
    pub fn crossing(&self, from: usize, last: usize) -> Vec<(String, String)> {
        let before = |step: &str| self.place(step).is_some_and(|place| place < from);
        let stretch = (self.steps.iter())
            .skip(from)
            .take((last + 1).saturating_sub(from));
        let mut taken: Vec<&(String, String)> = stretch.flat_map(|step| &step.takes).collect();
        if last + 1 >= self.steps.len() {
            taken.extend(&self.outputs);
        }
        let mut crossing: Vec<(usize, String, String)> = (taken.into_iter())
            .filter(|(step, _)| before(step))
            .filter_map(|(step, port)| Some((self.place(step)?, step.clone(), port.clone())))
            .collect();
        crossing.sort();
        crossing.dedup();
        (crossing.into_iter())
            .map(|(_, step, port)| (step, port))
            .collect()
    }
}

impl Shape {
    /// The recipe's own inputs, artifacts and texts, that a step before `from` takes,
    /// each once, in the order of their names: what a continuation from `from` must be
    /// given as the run it continues was.
    pub fn inputs_before(&self, from: usize) -> Vec<String> {
        let mut used: Vec<String> = (self.steps.iter().take(from))
            .flat_map(|step| step.uses.iter().cloned())
            .collect();
        used.sort();
        used.dedup();
        used
    }
}

fn of_step(binding: &Binding) -> Option<(String, String)> {
    match binding {
        Binding::Step { step, port } => Some((step.clone(), port.clone())),
        Binding::Input(_) => None,
    }
}
